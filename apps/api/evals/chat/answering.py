import logging
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from uuid import uuid4

from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatEvent, ChatProvider, ChatRequest
from app.core.ai.chat.models import ChatModel
from app.core.ai.judges.base import Judge
from app.core.index_status import READY
from app.core.model_calls import call_model
from app.core.models import Document
from app.core.search.passages import LibraryPassage
from app.features.chat.ai import ChatAi
from app.features.chat.conversation import NewChat
from app.features.chat.prompt import HistoryTurn, build_prompt, find_cited_sources, number_evidence
from app.features.chat.reply_events import find_evidence, understand
from app.features.chat.schemas import RetryInput
from app.features.chat.scope import resolve_scope
from evals.chat.errors import EvalError
from evals.chat.judging import judge_reply, judging_cost
from evals.chat.library import Library
from evals.chat.limits import spent_by_user
from evals.chat.results import FoundPassage, Result
from evals.chat.scoring import fail, has_every_page, is_answerable
from evals.questions.cases import Page, Question

ATTEMPTS = 3
RETRY_PAUSE_SECONDS = 10
QUIZ_PROBLEM = "The app read the question as a request for a quiz."

search_logger = logging.getLogger("app.core.search")


@dataclass(frozen=True)
class EvalModels:
    chat_model: ChatModel
    ai: ChatAi
    judge: Judge


class Interrupted(Exception):
    pass


class WatchedProvider:
    def __init__(self, provider: ChatProvider) -> None:
        self.provider = provider
        self.error: Exception | None = None

    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]:
        try:
            yield from self.provider.stream(request)
        except Exception as error:
            self.error = error
            raise


class WarningCollector(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.WARNING)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


def ask(db: Session, library: Library, models: EvalModels, question: Question) -> Result:
    document = library.documents[question.opened.document]
    if document.index_status != READY:
        return fail(question, f"{document.title} isn't indexed: {document.index_error}")

    spent_before = spent_by_user(db, library.user_id)
    result = answer_with_retries(db, library, models, question, document)
    app_cost = spent_by_user(db, library.user_id) - spent_before
    return result.model_copy(update={"cost_usd": app_cost + judging_cost(result.verdicts)})


def answer_with_retries(
    db: Session, library: Library, models: EvalModels, question: Question, document: Document
) -> Result:
    for attempt in range(1, ATTEMPTS + 1):
        try:
            return answer(db, library, models, question, document)
        except Interrupted as error:
            if attempt == ATTEMPTS:
                raise EvalError(f"{question.id} failed {ATTEMPTS} times: {error}") from None
            time.sleep(RETRY_PAUSE_SECONDS)


def answer(db: Session, library: Library, models: EvalModels, question: Question, document: Document) -> Result:
    provider = WatchedProvider(models.ai.provider_for(models.chat_model))
    chat = open_chat(db, library, models, provider, question, document)
    understanding = understand(db, chat, None)
    if provider.error is not None:
        raise Interrupted(str(provider.error))
    if understanding.wants_quiz and not understanding.rest:
        return fail(question, QUIZ_PROBLEM)

    with stop_on_search_warnings():
        evidence, notice = find_evidence(db, chat, understanding.search_query)
        if notice:
            raise Interrupted(notice)

    request, sources = build_prompt(
        chat.model,
        understanding.rest if understanding.wants_quiz else chat.question,
        chat.context,
        chat.history,
        evidence,
        quiz_follows=understanding.wants_quiz,
    )
    call = call_model(db, chat.user_id, chat.provider, request)
    if call.error is not None:
        raise Interrupted(str(call.error))

    passages = describe_passages(library, evidence)
    cited = [source.source_id for source in find_cited_sources(call.content, sources)]
    page_found = None
    if is_answerable(question):
        found = {Page(document=passage.document, page=passage.page) for passage in passages}
        page_found = has_every_page(question.pages, found)
    _, sent = number_evidence(evidence)
    return Result(
        id=question.id,
        page_found=page_found,
        search_query=understanding.search_query,
        passages=passages,
        answer=call.content,
        was_cut_off=call.was_cut_off,
        cited=cited,
        verdicts=judge_reply(models.judge, question, sent, call.content, bool(cited)),
    )


def open_chat(
    db: Session,
    library: Library,
    models: EvalModels,
    provider: ChatProvider,
    question: Question,
    document: Document,
) -> NewChat:
    model = models.chat_model
    scope = resolve_scope(db, library.user_id, RetryInput(model=model.id, scope="course"), document)
    return NewChat(
        user_id=library.user_id,
        conversation_id=uuid4(),
        document_id=document.id,
        file_type=document.file_type,
        is_indexed=True,
        page=question.opened.page,
        model=model,
        provider=provider,
        retrieval=models.ai.retrieval,
        question=question.question,
        context=[],
        stored_context=[],
        history=[HistoryTurn(turn.question, turn.answer) for turn in question.history],
        scope=scope,
    )


@contextmanager
def stop_on_search_warnings() -> Iterator[None]:
    collector = WarningCollector()
    search_logger.addHandler(collector)
    try:
        yield
    finally:
        search_logger.removeHandler(collector)
    if collector.messages:
        raise Interrupted("; ".join(collector.messages))


def describe_passages(library: Library, evidence: list[LibraryPassage]) -> list[FoundPassage]:
    titles = {document.id: title for title, document in library.documents.items()}
    return [
        FoundPassage(
            source_id=f"S{number}",
            document=titles[passage.document_id],
            page=passage.location.get("page") or passage.location["slide"],
            text=passage.text,
        )
        for number, passage in enumerate(evidence, start=1)
    ]
