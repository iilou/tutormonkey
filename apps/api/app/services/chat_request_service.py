from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from itertools import pairwise
from typing import Literal
from uuid import UUID

from sqlalchemy.orm import Session, sessionmaker

from app.core.chat_models import DEFAULT_CHAT_MODEL, ChatModel
from app.core.config import Settings
from app.integrations.chat_provider import ProviderUsage
from app.models.chat_usage import AiRequest
from app.models.conversation import Message
from app.repositories.chat_usage_repository import ACTIVE_STATUSES, ChatUsageRepository
from app.repositories.conversation_repository import ConversationRepository
from app.repositories.document_repository import DocumentRepository
from app.schemas.chat_prompt import ChatPromptInput
from app.schemas.chat_request import ChatRequestResponse, TerminalStatus
from app.schemas.citation import Citation
from app.services.chat_prompt import MAX_HISTORY_TURNS, HistoryTurn, PreparedChat, build_prompt
from app.services.conversation_service import ConversationNotFound

REQUEST_LEASE = timedelta(minutes=2)
RECOVERY_BATCH_SIZE = 50
TOKENS_PER_MILLION = Decimal(1_000_000)


class ChatRequestNotFound(Exception):
    pass


class IdempotencyConflict(Exception):
    pass


class ChatBudgetUnavailable(Exception):
    pass


class EvidenceChanged(Exception):
    pass


class ChatBudgetExceeded(Exception):
    def __init__(self, scope: Literal["user", "global"]) -> None:
        self.scope = scope


@dataclass(frozen=True, slots=True)
class ChatReservation:
    request: ChatRequestResponse
    prompt: PreparedChat | None
    retrieval: "ChatRetrievalContext | None" = None


@dataclass(frozen=True, slots=True)
class ChatRetrievalContext:
    user_id: UUID
    document_id: UUID
    question: str
    input_limit: int


class ChatRequestService:
    def __init__(
        self, sessions: sessionmaker[Session], settings: Settings,
        *, clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self.sessions = sessions
        self.settings = settings
        self.clock = clock

    def reserve_chat(
        self, user_id: UUID, conversation_id: UUID, key: UUID, data: ChatPromptInput,
        *, model: ChatModel = DEFAULT_CHAT_MODEL,
    ) -> ChatReservation:
        with self.sessions.begin() as session:
            conversations = ConversationRepository(session)
            conversation = conversations.find_owned_for_write(user_id, conversation_id)
            if conversation is None:
                raise ConversationNotFound()
            usage = ChatUsageRepository(session)
            retry = usage.find_retry(user_id, key)
            if retry is not None:
                return self._replay(retry, conversation_id, model)
            if not (self.settings.ollama_enabled if model.local else self.settings.chat_budget_configured):
                raise ChatBudgetUnavailable()

            document = DocumentRepository(session).find_owned(user_id, conversation.document_id)
            if document is None:
                raise ConversationNotFound()
            recent = reversed(conversations.recent_messages(conversation_id, 2 * MAX_HISTORY_TURNS))
            history = [
                HistoryTurn(question.content, answer.content, frozenset(answer.evidence_document_ids))
                for question, answer in pairwise(recent)
                if question.role == "user" and answer.role == "assistant" and answer.status == "completed"
                and (model.local or self.settings.hosted_library_evidence_enabled or not answer.evidence_document_ids)
            ]
            prompt = build_prompt(data, history, file_type=document.file_type, file_size=document.file_size, model=model)
            cost = price_usage(
                ProviderUsage(model.max_input_tokens, model.max_output_tokens),
                model.input_usd_per_million, model.output_usd_per_million,
            )
            now = self.clock().astimezone(UTC)
            request = usage.insert_reservation(
                user_id, key, model, prompt_version=prompt.prompt_version, reserved_cost=cost,
                now=now, expires_at=now + REQUEST_LEASE,
            )
            if request is None:
                retry = usage.find_retry(user_id, key)
                if retry is None:
                    raise RuntimeError("The duplicate request could not be read.")
                return self._replay(retry, conversation_id, model)

            self._reserve_balance(usage, request, now)
            answer = Message(
                conversation_id=conversation_id, role="assistant", status="pending", content="",
                selected_context=[passage.model_dump() for passage in prompt.passages],
            )
            conversations.append_turn(Message(
                conversation_id=conversation_id, role="user", status="completed", content=data.question,
            ), answer)
            request.message_id = answer.id
            retrieval = (
                ChatRetrievalContext(user_id, document.id, data.question, model.max_input_tokens)
                if model.local or self.settings.hosted_library_evidence_enabled else None
            )
            return ChatReservation(ChatRequestResponse.model_validate(request), prompt, retrieval)

    @staticmethod
    def _replay(retry: tuple[AiRequest, UUID | None], conversation_id: UUID, model: ChatModel) -> ChatReservation:
        request, original_conversation = retry
        if original_conversation != conversation_id or request.model != model.id or request.provider != model.provider:
            raise IdempotencyConflict()
        return ChatReservation(ChatRequestResponse.model_validate(request), None)

    def _reserve_balance(self, usage: ChatUsageRepository, request: AiRequest, now: datetime) -> None:
        usage.lock_balances()
        daily = usage.get_daily_usage(request.user_id, request.usage_date)
        committed = daily.reserved_cost + daily.spent_cost if daily is not None else Decimal(0)
        if request.reserved_cost and committed + request.reserved_cost > self.settings.chat_daily_user_limit_usd:
            raise ChatBudgetExceeded("user")
        if request.reserved_cost and usage.global_committed_cost() + request.reserved_cost > self.settings.chat_global_limit_usd:
            raise ChatBudgetExceeded("global")
        if daily is None:
            daily = usage.add_daily_usage(request.user_id, request.usage_date, now)
        daily.reserved_cost += request.reserved_cost
        daily.updated_at = now

    def get_status(self, user_id: UUID, request_id: UUID) -> ChatRequestResponse:
        with self.sessions() as session:
            request = ChatUsageRepository(session).find_visible(user_id, request_id)
            if request is None:
                raise ChatRequestNotFound()
            return ChatRequestResponse.model_validate(request)

    def start_dispatch(
        self, request_id: UUID, *, retrieval: ChatRetrievalContext | None = None,
        evidence: set[UUID] | None = None, prompt_version: str | None = None,
    ) -> bool:
        with self.sessions.begin() as session:
            if retrieval is not None and evidence and not DocumentRepository(session).lock_available_ids(
                retrieval.user_id, evidence | {retrieval.document_id},
            ):
                raise EvidenceChanged()
            usage, request, message = self._lock_request(session, request_id)
            if request.status != "reserved":
                return False
            now = self.clock().astimezone(UTC)
            if message is None or request.expires_at <= now:
                self._finish(usage, request, message, "interrupted", now)
                return False
            request.status = "running"
            request.expires_at = now + REQUEST_LEASE
            if prompt_version is not None:
                request.prompt_version = prompt_version
            if evidence:
                message.evidence_document_ids = sorted(evidence)
            message.status = "streaming"
            return True

    def save_partial(
        self, request_id: UUID, content: str, *, retrieval: ChatRetrievalContext | None = None,
        evidence: set[UUID] | None = None,
    ) -> bool:
        with self.sessions.begin() as session:
            if retrieval is not None and evidence and not DocumentRepository(session).lock_available_ids(
                retrieval.user_id, evidence | {retrieval.document_id},
            ):
                return False
            _, request, message = self._lock_request(session, request_id)
            if request.status != "running" or message is None or request.expires_at <= self.clock():
                return False
            message.content = clean_response(content)
            return True

    def finish(
        self, request_id: UUID, status: TerminalStatus, *,
        content: str | None = None, reported: ProviderUsage | None = None,
        actual_model: str | None = None,
        citations: tuple[Citation, ...] = (), retrieval: ChatRetrievalContext | None = None,
        evidence: set[UUID] | None = None,
    ) -> ChatRequestResponse:
        if reported is not None:
            validate_provider_usage(reported)
        with self.sessions.begin() as session:
            if retrieval is not None and evidence and not DocumentRepository(session).lock_available_ids(
                retrieval.user_id, evidence | {retrieval.document_id},
            ):
                status = "interrupted"
            usage, request, message = self._lock_request(session, request_id)
            now = self.clock().astimezone(UTC)
            if request.status in ACTIVE_STATUSES:
                if request.status == "reserved" and (reported is not None or status == "completed"):
                    raise ValueError("A completed or billed request must have been dispatched.")
                self._finish(usage, request, message, status, now, content=content, reported=reported)
                if (
                    status == "completed" and message is not None and citations
                    and all(source.document_id in message.evidence_document_ids for source in citations)
                ):
                    message.citations = [source.model_dump(mode="json") for source in citations]
            elif request.cost_basis == "reserved_estimate" and reported is not None:
                self._reconcile(usage, request, reported, now)
            if (
                request.actual_model is None and request.cost_basis != "not_dispatched"
                and isinstance(actual_model, str) and 1 <= len(actual_model) <= 128 and actual_model.isascii()
                and all(character.isalnum() or character in "-_.:/" for character in actual_model)
            ):
                request.actual_model = actual_model
            return ChatRequestResponse.model_validate(request)

    def recover_stale(self) -> int:
        now = self.clock().astimezone(UTC)
        with self.sessions() as session:
            request_ids = ChatUsageRepository(session).expired_requests(now, RECOVERY_BATCH_SIZE)
        recovered = 0
        for request_id in request_ids:
            with self.sessions.begin() as session:
                usage, request, message = self._lock_request(session, request_id)
                if request.status in ACTIVE_STATUSES and request.expires_at <= now:
                    self._finish(usage, request, message, "interrupted", now)
                    recovered += 1
        return recovered

    @staticmethod
    def _lock_request(session: Session, request_id: UUID) -> tuple[ChatUsageRepository, AiRequest, Message | None]:
        usage = ChatUsageRepository(session)
        visible = usage.lock_related_document(request_id)
        request = usage.lock_request(request_id)
        if request is None:
            raise ChatRequestNotFound()
        message = ConversationRepository(session).request_message(request.message_id) if visible else None
        return usage, request, message

    @staticmethod
    def _finish(
        usage: ChatUsageRepository, request: AiRequest, message: Message | None,
        status: TerminalStatus, now: datetime, *,
        content: str | None = None, reported: ProviderUsage | None = None,
    ) -> None:
        usage.lock_balances()
        daily = usage.get_daily_usage(request.user_id, request.usage_date)
        if daily is None:
            raise RuntimeError("The request has no usage balance.")
        daily.reserved_cost -= request.reserved_cost
        if reported is not None:
            set_reported_cost(request, reported)
        elif request.status == "running":
            request.cost_basis = "reserved_estimate"
            request.charged_cost = request.reserved_cost
        else:
            request.cost_basis = "not_dispatched"
            request.charged_cost = Decimal(0)
        daily.spent_cost += request.charged_cost
        daily.updated_at = now
        request.status = status
        request.completed_at = now
        if message is not None:
            message.status = "cancelled" if status == "interrupted" else status
            if content is not None:
                message.content = clean_response(content)

    @staticmethod
    def _reconcile(
        usage: ChatUsageRepository, request: AiRequest, reported: ProviderUsage, now: datetime,
    ) -> None:
        usage.lock_balances()
        daily = usage.get_daily_usage(request.user_id, request.usage_date)
        if daily is None or request.charged_cost is None:
            raise RuntimeError("The request has no estimated charge to reconcile.")
        previous = request.charged_cost
        set_reported_cost(request, reported)
        daily.spent_cost += request.charged_cost - previous
        daily.updated_at = now


def price_usage(usage: ProviderUsage, input_price: Decimal, output_price: Decimal) -> Decimal:
    return (usage.input_tokens * input_price + usage.output_tokens * output_price) / TOKENS_PER_MILLION


def set_reported_cost(request: AiRequest, usage: ProviderUsage) -> None:
    request.input_tokens = usage.input_tokens
    request.output_tokens = usage.output_tokens
    request.cost_basis = "reported"
    request.charged_cost = price_usage(usage, request.input_usd_per_million, request.output_usd_per_million)


def validate_provider_usage(usage: ProviderUsage) -> None:
    if any(type(count) is not int or not 0 <= count <= 2**63 - 1
           for count in (usage.input_tokens, usage.output_tokens)):
        raise ValueError("Invalid provider usage.")


def clean_response(content: str) -> str:
    return content.replace("\x00", "\ufffd")
