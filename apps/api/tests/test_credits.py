from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import text, update

from app.core.credits import CREDIT_CAP_USD, DAILY_CREDIT_USD, CreditMessages, find_credit_refusal
from app.core.models import Chunk, Profile
from app.features.indexing.errors import IndexingError
from app.features.indexing.service import index_document
from tests.fakes import FakeChatProvider, FakeEmbedder, FakeReranker, fake_indexing_ai, vector_pointing_at
from tests.pdfs import text_pdf
from tests.test_chat import ask, parse_events
from tests.test_indexing import add_document

LUNA = "gpt-6-luna"
LUNA_CALL_COST = Decimal("0.00002")
FULL = CREDIT_CAP_USD


class PaidEmbedder(FakeEmbedder):
    usd_per_million_tokens = Decimal("1000")


@pytest.fixture
def paid_models(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openai_api_key", "key")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal("10"))


def credits_of(session, user_id: UUID) -> tuple[Decimal, Decimal]:
    session.expire_all()
    profile = session.get(Profile, user_id)
    return profile.llm_credit, profile.embedding_credit


def set_credits(session, user_id: UUID, llm: str = str(FULL), embedding: str = str(FULL)) -> None:
    session.execute(
        update(Profile)
        .where(Profile.user_id == user_id)
        .values(llm_credit=Decimal(llm), embedding_credit=Decimal(embedding))
    )
    session.commit()


def add_chunk(session, conversation) -> None:
    session.add(
        Chunk(
            document_id=conversation["document"]["id"],
            chunk_index=0,
            text="The mitochondria is the powerhouse of the cell.",
            embedding=vector_pointing_at(3),
            embedding_model=FakeEmbedder.model_name,
            location={"kind": "pdf", "page": 1},
        )
    )
    session.commit()


def test_new_user_starts_with_full_credit(client, create_user):
    _, headers = create_user()

    response = client.get("/credits", headers=headers)

    assert response.status_code == 200
    assert response.json() == {"chat": float(FULL), "indexing": float(FULL), "cap": float(FULL)}


def test_google_user_without_profile_gets_full_credit(client, create_user, session):
    user_id, headers = create_user()
    delete_profile(session, user_id)

    response = client.get("/credits", headers=headers)

    assert response.json() == {"chat": float(FULL), "indexing": float(FULL), "cap": float(FULL)}
    assert credits_of(session, user_id) == (FULL, FULL)


def test_paid_question_without_profile_is_answered_and_charged(client, conversation, fake_ai, paid_models, session):
    fake_ai(FakeChatProvider(["OK"]))
    delete_profile(session, conversation["user_id"])

    ask(client, conversation, model=LUNA)

    llm_credit, _ = credits_of(session, conversation["user_id"])
    assert llm_credit == FULL - 2 * LUNA_CALL_COST


def delete_profile(session, user_id: UUID) -> None:
    session.execute(text("delete from profiles where user_id = :id"), {"id": user_id})
    session.commit()


def test_credits_need_sign_in(client):
    assert client.get("/credits").status_code == 401


def test_credits_show_only_the_signed_in_user(client, create_user, session):
    user_id, headers = create_user()
    other_user_id, _ = create_user()
    set_credits(session, other_user_id, llm="-0.50", embedding="0.10")

    response = client.get("/credits", headers=headers)

    assert response.json()["chat"] == float(FULL)
    assert credits_of(session, user_id) == (FULL, FULL)


def test_chat_and_rewrite_are_charged_to_chat_credit(client, conversation, fake_ai, paid_models, session):
    fake_ai(FakeChatProvider(["OK"]))

    ask(client, conversation, model=LUNA)

    llm_credit, embedding_credit = credits_of(session, conversation["user_id"])
    assert llm_credit == FULL - 2 * LUNA_CALL_COST
    assert embedding_credit == FULL


def test_reranking_is_charged_to_chat_credit(client, conversation, fake_ai, paid_models, session):
    add_chunk(session, conversation)
    reranker = FakeReranker(usd_per_million_tokens=Decimal("1000"))
    fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3), reranker=reranker)

    ask(client, conversation)

    llm_credit, _ = credits_of(session, conversation["user_id"])
    assert reranker.calls
    assert llm_credit < FULL


def test_negative_chat_credit_skips_paid_reranking(client, conversation, fake_ai, paid_models, session):
    add_chunk(session, conversation)
    reranker = FakeReranker(usd_per_million_tokens=Decimal("1000"))
    fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3), reranker=reranker)
    set_credits(session, conversation["user_id"], llm="-0.01")

    response = ask(client, conversation)

    assert response.status_code == 200
    assert reranker.calls == []


def test_credit_refusal_ignores_free_calls_and_checks_the_global_limit_first(
    session,
    create_user,
    paid_models,
    test_settings,
    monkeypatch,
):
    user_id, _ = create_user()
    set_credits(session, user_id, llm="-0.01")
    messages = CreditMessages(global_limit="Paused.", out_of_credit="Out.")

    free_call = find_credit_refusal(session, user_id, "llm", False, messages)
    paid_call = find_credit_refusal(session, user_id, "llm", True, messages)
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(0))
    paid_call_over_limit = find_credit_refusal(session, user_id, "llm", True, messages)

    assert free_call is None
    assert paid_call == "Out."
    assert paid_call_over_limit == "Paused."


def test_query_embedding_is_charged_to_indexing_credit(client, conversation, fake_ai, paid_models, session):
    add_chunk(session, conversation)
    fake_ai(FakeChatProvider(["OK"]), PaidEmbedder(query_position=3))

    ask(client, conversation)

    _, embedding_credit = credits_of(session, conversation["user_id"])
    assert embedding_credit < FULL


def test_reply_that_crosses_zero_finishes_and_the_next_question_is_refused(
    client, conversation, fake_ai, paid_models, session
):
    fake_ai(FakeChatProvider(["OK"]))
    set_credits(session, conversation["user_id"], llm="0")

    first = ask(client, conversation, model=LUNA)
    second = ask(client, conversation, model=LUNA)

    assert parse_events(first.text)[-1][1]["status"] == "completed"
    assert credits_of(session, conversation["user_id"])[0] < 0
    assert second.status_code == 429
    assert second.json()["detail"] == "You're out of chat credit. It refills by $0.20 at midnight UTC."


def test_local_models_work_with_negative_credit(client, conversation, fake_ai, session):
    fake_ai(FakeChatProvider(["OK"]))
    set_credits(session, conversation["user_id"], llm="-0.10")

    response = ask(client, conversation)

    assert response.status_code == 200


def test_global_limit_refuses_paid_questions(client, conversation, fake_ai, paid_models, test_settings, monkeypatch):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", LUNA_CALL_COST)
    ask(client, conversation, model=LUNA)

    response = ask(client, conversation, model=LUNA)

    assert response.status_code == 429
    assert response.json()["detail"] == "TutorMonkey reached today's AI limit. It resets at midnight UTC."


def test_negative_indexing_credit_pauses_vector_search(client, conversation, fake_ai, paid_models, session):
    add_chunk(session, conversation)
    embedder = PaidEmbedder(query_position=3)
    fake_ai(FakeChatProvider(["OK"]), embedder)
    set_credits(session, conversation["user_id"], embedding="-0.01")

    response = ask(client, conversation)

    notices = [data["detail"] for name, data in parse_events(response.text) if name == "notice"]
    assert embedder.queries == []
    assert notices == [
        "You're out of search credit, so only keyword search is used. It refills by $0.20 at midnight UTC."
    ]


def test_negative_indexing_credit_stops_indexing(session, create_user, fake_storage, paid_models):
    user_id, _ = create_user()
    set_credits(session, user_id, embedding="-0.01")
    fake_storage["key"] = text_pdf("Some text to index.")
    document = add_document(session, user_id, "key", size=len(fake_storage["key"]))

    with pytest.raises(IndexingError, match="out of indexing credit"):
        index_document(session, document, fake_indexing_ai(PaidEmbedder()))


def test_indexing_charges_the_document_owner(session, create_user, fake_storage, paid_models):
    user_id, _ = create_user()
    fake_storage["key"] = text_pdf("Some text to index.")
    document = add_document(session, user_id, "key", size=len(fake_storage["key"]))

    index_document(session, document, fake_indexing_ai(PaidEmbedder()))

    assert credits_of(session, user_id) == (FULL, FULL - Decimal("0.01"))


def test_disabled_personal_credits_still_count_toward_the_global_limit(
    client, conversation, fake_ai, paid_models, test_settings, monkeypatch, session
):
    fake_ai(FakeChatProvider(["OK"]))
    monkeypatch.setattr(test_settings, "personal_credits_enabled", False)
    set_credits(session, conversation["user_id"], llm="-1")
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", LUNA_CALL_COST)

    first = ask(client, conversation, model=LUNA)
    second = ask(client, conversation, model=LUNA)

    assert first.status_code == 200
    assert credits_of(session, conversation["user_id"])[0] == Decimal("-1")
    assert second.status_code == 429


@pytest.mark.parametrize(
    ("before", "after"),
    [
        (FULL - 2 * DAILY_CREDIT_USD, FULL - DAILY_CREDIT_USD),
        (FULL - DAILY_CREDIT_USD / 2, FULL),
        (FULL, FULL),
        (-DAILY_CREDIT_USD / 4, DAILY_CREDIT_USD * 3 / 4),
    ],
)
def test_nightly_refill_adds_one_day_up_to_the_cap(session, create_user, before, after):
    user_id, _ = create_user()
    set_credits(session, user_id, llm=str(before), embedding=str(before))

    session.execute(text("select public.refill_credits()"))

    assert credits_of(session, user_id) == (after, after)


def test_refill_function_is_private(session):
    query = text("select has_function_privilege('public', 'public.refill_credits()', 'execute')")

    assert session.scalar(query) is False


def test_new_profile_starts_with_full_credit(session, create_user):
    user_id, _ = create_user()

    assert credits_of(session, user_id) == (FULL, FULL)
