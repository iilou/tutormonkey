from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.integrations.chat_provider import ProviderUsage
from app.models.chat_usage import AiRequest, DailyUsage
from app.models.conversation import Conversation, Message
from app.models.document import Document
from app.schemas.chat_prompt import ChatPromptInput
from app.services.chat_request_service import (
    REQUEST_LEASE, ChatBudgetExceeded, ChatBudgetUnavailable, ChatRequestService, IdempotencyConflict,
)
from app.services.conversation_service import ConversationNotFound

RESERVATION = Decimal("0.0029696")
USAGE = ProviderUsage(100, 50)
REPORTED_COST = Decimal("0.000035")
QUESTION = ChatPromptInput.model_validate({
    "question": "Explain this sentence.",
    "current": {"kind": "text", "start": 0, "end": 5, "text": "Start"},
})


def add_user(sessions) -> UUID:
    user_id = uuid4()
    with sessions.begin() as session:
        session.execute(text("insert into auth.users values (:id)"), {"id": user_id})
    return user_id


def add_conversation(sessions, user_id: UUID) -> UUID:
    with sessions.begin() as session:
        document = Document(
            user_id=user_id, title="Notes", file_type="text", file_size=40,
            storage_key=f"test/{uuid4()}", upload_status="available",
        )
        session.add(document)
        session.flush()
        conversation = Conversation(document_id=document.id, title="Test")
        session.add(conversation)
        session.flush()
        return conversation.id


class Clock:
    now = datetime(2026, 11, 24, 23, 59, 30, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def workspace(document_api):
    sessions = document_api
    clock = Clock()
    user, other = add_user(sessions), add_user(sessions)
    conversation = add_conversation(sessions, user)
    service = ChatRequestService(sessions, Settings(
        chat_daily_user_limit_usd=RESERVATION * 4, chat_global_limit_usd=RESERVATION * 8,
    ), clock=clock)
    return service, sessions, clock, user, other, conversation


def test_admission_persists_one_turn_and_refuses_cross_conversation_replay(workspace) -> None:
    service, sessions, clock, user, other, conversation = workspace
    key = uuid4()
    with pytest.raises(ConversationNotFound):
        service.reserve_chat(other, conversation, key, QUESTION)
    with pytest.raises(ChatBudgetUnavailable):
        ChatRequestService(sessions, Settings(), clock=clock).reserve_chat(user, conversation, key, QUESTION)

    admitted = service.reserve_chat(user, conversation, key, QUESTION)
    assert admitted.prompt is not None
    assert admitted.request.status == "reserved"
    assert admitted.request.message_id is not None
    replay = service.reserve_chat(user, conversation, key, QUESTION)
    assert replay.request == admitted.request
    assert replay.prompt is None
    another = add_conversation(sessions, user)
    with pytest.raises(IdempotencyConflict):
        service.reserve_chat(user, another, key, QUESTION)
    with sessions() as session:
        messages = session.scalars(select(Message).order_by(Message.sequence_number)).all()
        assert [(row.role, row.status) for row in messages] == [("user", "completed"), ("assistant", "pending")]
        assert messages[1].selected_context == [{"kind": "text", "start": 0, "end": 5, "text": "Start"}]
        request = session.get(AiRequest, admitted.request.id)
        assert request.reserved_cost == RESERVATION
        assert request.charged_cost is None
        assert request.prompt_version == admitted.prompt.prompt_version
    assert service.start_dispatch(admitted.request.id)
    assert not service.start_dispatch(admitted.request.id)


@pytest.mark.parametrize("status", ["completed", "failed", "cancelled"])
def test_terminal_usage_is_charged_once_on_original_utc_date(workspace, status: str) -> None:
    service, sessions, clock, user, _, conversation = workspace
    request = service.reserve_chat(user, conversation, uuid4(), QUESTION).request
    assert service.start_dispatch(request.id)
    assert service.save_partial(request.id, "First line")
    original_date = clock.now.date()
    clock.now += timedelta(minutes=1)
    result = service.finish(request.id, status, content="Final content", reported=USAGE)
    again = service.finish(request.id, "failed", content="Ignored", reported=ProviderUsage(300, 400))
    assert again == result
    assert result.status == status
    assert not service.save_partial(request.id, "Late text")
    with sessions() as session:
        balance = session.get(DailyUsage, (user, original_date))
        assert balance.reserved_cost == 0
        assert balance.spent_cost == REPORTED_COST
        assert session.get(DailyUsage, (user, clock.now.date())) is None
        usage = session.get(AiRequest, request.id)
        assert (usage.input_tokens, usage.output_tokens, usage.cost_basis) == (100, 50, "reported")
        message = session.get(Message, result.message_id)
        assert (message.status, message.content) == (status, "Final content")


def test_recovery_releases_undispatched_cost_and_reconciles_estimates(workspace) -> None:
    service, sessions, clock, user, _, conversation = workspace
    running = service.reserve_chat(user, conversation, uuid4(), QUESTION).request
    idle = service.reserve_chat(user, conversation, uuid4(), QUESTION).request
    assert service.start_dispatch(running.id)
    assert service.save_partial(running.id, "Partial text")
    day = clock.now.date()
    clock.now += REQUEST_LEASE
    assert service.recover_stale() == 2
    assert service.recover_stale() == 0
    assert not service.start_dispatch(idle.id)
    with sessions() as session:
        balance = session.get(DailyUsage, (user, day))
        assert (balance.reserved_cost, balance.spent_cost) == (0, RESERVATION)
        running_record = session.get(AiRequest, running.id)
        idle_record = session.get(AiRequest, idle.id)
        assert (running_record.status, running_record.cost_basis, running_record.input_tokens) == (
            "interrupted", "reserved_estimate", None,
        )
        assert (idle_record.status, idle_record.cost_basis, idle_record.charged_cost) == (
            "interrupted", "not_dispatched", 0,
        )
        message = session.get(Message, running.message_id)
        assert (message.status, message.content) == ("cancelled", "Partial text")
    result = service.finish(running.id, "completed", content="Late text", reported=ProviderUsage(0, 0))
    assert result.status == "interrupted"
    service.finish(running.id, "completed", reported=USAGE)
    with sessions() as session:
        record = session.get(AiRequest, running.id)
        assert (record.input_tokens, record.output_tokens, record.cost_basis) == (0, 0, "reported")
        assert session.get(DailyUsage, (user, day)).spent_cost == 0
        assert session.get(Message, running.message_id).content == "Partial text"


def test_daily_reset_does_not_reset_global_ceiling(workspace) -> None:
    _, sessions, clock, user, _, conversation = workspace
    service = ChatRequestService(sessions, Settings(
        chat_daily_user_limit_usd=RESERVATION, chat_global_limit_usd=2 * RESERVATION,
    ), clock=clock)
    service.reserve_chat(user, conversation, uuid4(), QUESTION)
    with pytest.raises(ChatBudgetExceeded) as daily:
        service.reserve_chat(user, conversation, uuid4(), QUESTION)
    assert daily.value.scope == "user"
    clock.now += timedelta(days=1)
    service.reserve_chat(user, conversation, uuid4(), QUESTION)
    clock.now += timedelta(days=1)
    with pytest.raises(ChatBudgetExceeded) as global_budget:
        service.reserve_chat(user, conversation, uuid4(), QUESTION)
    assert global_budget.value.scope == "global"
    with sessions() as session:
        assert session.scalar(select(func.count()).select_from(AiRequest)) == 2
        assert session.scalar(select(func.count()).select_from(Message)) == 4


@pytest.mark.anyio
async def test_request_status_is_private_and_deletion_preserves_only_billing(workspace, client, credentials) -> None:
    service, sessions, clock, user, other, conversation = workspace
    request = service.reserve_chat(user, conversation, uuid4(), QUESTION).request
    assert service.start_dispatch(request.id)
    path = f"/ai/requests/{request.id}"
    assert (await client.get(path)).status_code == 401
    assert (await client.get(path, headers=credentials(other))).status_code == 404
    response = await client.get(path, headers=credentials(user))
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "private, no-store"
    assert set(response.json()) == {"id", "message_id", "status", "model", "created_at", "completed_at"}
    assert response.json()["status"] == "running"
    assert (await client.delete(f"/conversations/{conversation}", headers=credentials(user))).status_code == 204
    assert (await client.get(path, headers=credentials(user))).status_code == 404
    assert not service.save_partial(request.id, "Late response")
    service.finish(request.id, "cancelled", content="Late response", reported=USAGE)
    with sessions() as session:
        assert session.get(DailyUsage, (user, clock.now.date())).spent_cost == REPORTED_COST
        assert session.get(AiRequest, request.id).message_id is None
        assert session.scalar(select(func.count()).select_from(Message)) == 0


@pytest.mark.anyio
async def test_deleted_document_prevents_dispatch_and_releases_reservation(workspace, api, client, credentials) -> None:
    class Storage:
        def delete(self, _key: str) -> None:
            pass

    api.state.object_storage = Storage()
    service, sessions, clock, user, _, conversation = workspace
    request = service.reserve_chat(user, conversation, uuid4(), QUESTION).request
    with sessions() as session:
        document_id = session.get(Conversation, conversation).document_id
    assert (await client.delete(f"/documents/{document_id}", headers=credentials(user))).status_code == 204
    assert not service.start_dispatch(request.id)
    with sessions() as session:
        balance = session.get(DailyUsage, (user, clock.now.date()))
        assert (balance.reserved_cost, balance.spent_cost) == (0, 0)
        row = session.get(AiRequest, request.id)
        assert (row.status, row.message_id, row.cost_basis) == ("interrupted", None, "not_dispatched")


def test_concurrent_reservations_enforce_both_caps_and_claim_dispatch_once(concurrency_database) -> None:
    sessions = sessionmaker(bind=concurrency_database)
    users = [add_user(sessions) for _ in range(3)]
    rooms = [(user, add_conversation(sessions, user)) for user in (users[0], users[0], *users[1:])]
    service = ChatRequestService(sessions, Settings(
        chat_daily_user_limit_usd=RESERVATION, chat_global_limit_usd=RESERVATION * 2,
    ), clock=Clock())
    barrier = Barrier(len(rooms))

    def reserve(room):
        barrier.wait(timeout=5)
        try:
            return service.reserve_chat(*room, uuid4(), QUESTION)
        except ChatBudgetExceeded as exc:
            return exc.scope

    with ThreadPoolExecutor(max_workers=len(rooms)) as pool:
        results = list(pool.map(reserve, rooms))
        accepted = [result for result in results if not isinstance(result, str)]
        assert len(accepted) == 2
        caps = [result for result in results if isinstance(result, str)]
        assert "global" in caps
        assert sum(not isinstance(result, str) for result in results[:2]) <= 1
        barrier = Barrier(len(rooms))

        def dispatch(_):
            barrier.wait(timeout=5)
            return service.start_dispatch(accepted[0].request.id)

        assert list(pool.map(dispatch, rooms)).count(True) == 1
    with sessions() as session:
        balances = session.scalars(select(DailyUsage)).all()
        assert len(balances) == 2
        assert all(balance.reserved_cost == RESERVATION for balance in balances)
        assert session.scalar(select(func.count()).select_from(AiRequest)) == 2


def test_concurrent_retry_on_different_documents_cannot_reuse_the_same_key(concurrency_database) -> None:
    sessions = sessionmaker(bind=concurrency_database)
    user = add_user(sessions)
    rooms = [add_conversation(sessions, user) for _ in range(2)]
    service = ChatRequestService(sessions, Settings(
        chat_daily_user_limit_usd=RESERVATION * 2, chat_global_limit_usd=RESERVATION * 2,
    ), clock=Clock())
    key = uuid4()
    barrier = Barrier(2)

    def reserve(room):
        barrier.wait(timeout=5)
        try:
            return service.reserve_chat(user, room, key, QUESTION)
        except IdempotencyConflict:
            return None

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sum(result is not None for result in pool.map(reserve, rooms)) == 1
    with sessions() as session:
        assert session.scalar(select(func.count()).select_from(AiRequest)) == 1
        assert session.scalar(select(func.count()).select_from(Message)) == 2


def test_concurrent_reservations_for_one_account_share_its_daily_cap(concurrency_database) -> None:
    sessions = sessionmaker(bind=concurrency_database)
    user = add_user(sessions)
    rooms = [add_conversation(sessions, user) for _ in range(2)]
    clock = Clock()
    service = ChatRequestService(sessions, Settings(
        chat_daily_user_limit_usd=RESERVATION, chat_global_limit_usd=3 * RESERVATION,
    ), clock=clock)
    barrier = Barrier(2)

    def reserve(room):
        barrier.wait(timeout=5)
        try:
            service.reserve_chat(user, room, uuid4(), QUESTION)
            return "reserved"
        except ChatBudgetExceeded as exc:
            return exc.scope

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(reserve, rooms)) == ["reserved", "user"]
    with sessions() as session:
        assert session.get(DailyUsage, (user, clock.now.date())).reserved_cost == RESERVATION
        assert session.scalar(select(func.count()).select_from(AiRequest)) == 1
