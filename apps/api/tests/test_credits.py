from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import select, text, update

from app.core.models import Chunk, Profile
from app.features.indexing.chunking import IndexingError
from app.features.indexing.service import index_document
from tests.fakes import FakeChatProvider, FakeEmbedder, FakeReranker, vector_pointing_at
from tests.test_chat import ask, parse_events
from tests.test_indexing import add_document

LUNA = "gpt-6-luna"
LUNA_CALL_COST = Decimal("0.00002")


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


def set_credits(session, user_id: UUID, llm: str = "1.40", embedding: str = "1.40") -> None:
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
            location={"kind": "text", "start": 0, "end": 47},
        )
    )
    session.commit()


def test_new_user_starts_with_seven_days_of_credit(client, create_user):
    _, headers = create_user()

    response = client.get("/credits", headers=headers)

    assert response.status_code == 200
    assert response.json() == {"chat": 1.4, "indexing": 1.4, "cap": 1.4}


def test_google_user_without_profile_gets_full_credit(client, create_user, session):
    user_id, headers = create_user()
    delete_profile(session, user_id)

    response = client.get("/credits", headers=headers)

    assert response.json() == {"chat": 1.4, "indexing": 1.4, "cap": 1.4}
    assert credits_of(session, user_id) == (Decimal("1.40"), Decimal("1.40"))


def test_paid_question_without_profile_is_answered_and_charged(client, conversation, fake_ai, paid_models, session):
    fake_ai(FakeChatProvider(["OK"]))
    delete_profile(session, conversation["user_id"])

    ask(client, conversation, model=LUNA)

    llm_credit, _ = credits_of(session, conversation["user_id"])
    assert llm_credit == Decimal("1.40") - 2 * LUNA_CALL_COST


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

    assert response.json()["chat"] == 1.4
    assert credits_of(session, user_id) == (Decimal("1.40"), Decimal("1.40"))


def test_chat_and_rewrite_are_charged_to_chat_credit(client, conversation, fake_ai, paid_models, session):
    fake_ai(FakeChatProvider(["OK"]))

    ask(client, conversation, model=LUNA)

    llm_credit, embedding_credit = credits_of(session, conversation["user_id"])
    assert llm_credit == Decimal("1.40") - 2 * LUNA_CALL_COST
    assert embedding_credit == Decimal("1.40")


def test_reranking_is_charged_to_chat_credit(client, conversation, fake_ai, paid_models, session):
    add_chunk(session, conversation)
    reranker = FakeReranker(usd_per_million_tokens=Decimal("1000"))
    fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3), reranker=reranker)

    ask(client, conversation)

    llm_credit, _ = credits_of(session, conversation["user_id"])
    assert reranker.calls
    assert llm_credit < Decimal("1.40")


def test_query_embedding_is_charged_to_indexing_credit(client, conversation, fake_ai, paid_models, session):
    add_chunk(session, conversation)
    fake_ai(FakeChatProvider(["OK"]), PaidEmbedder(query_position=3))

    ask(client, conversation)

    _, embedding_credit = credits_of(session, conversation["user_id"])
    assert embedding_credit < Decimal("1.40")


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
    fake_storage["key"] = b"Some text to index."
    document = add_document(session, user_id, "key", size=19)

    with pytest.raises(IndexingError, match="out of indexing credit"):
        index_document(session, document, PaidEmbedder())


def test_indexing_charges_the_document_owner(session, create_user, fake_storage, paid_models):
    user_id, _ = create_user()
    fake_storage["key"] = b"Some text to index."
    document = add_document(session, user_id, "key", size=19)

    index_document(session, document, PaidEmbedder())

    assert credits_of(session, user_id) == (Decimal("1.40"), Decimal("1.40") - Decimal("0.01"))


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
    [("1.00", "1.20"), ("1.30", "1.40"), ("1.40", "1.40"), ("-0.05", "0.15")],
)
def test_nightly_refill_adds_one_day_up_to_seven(session, create_user, before, after):
    user_id, _ = create_user()
    set_credits(session, user_id, llm=before, embedding=before)

    session.execute(text("select public.refill_credits()"))

    assert credits_of(session, user_id) == (Decimal(after), Decimal(after))


def test_refill_function_is_private(session):
    query = text("select has_function_privilege('authenticated', 'public.refill_credits()', 'execute')")

    assert session.scalar(query) is False


def test_existing_profiles_get_full_credit_from_the_migration(schema_before):
    engine, new_migrations = schema_before("20261218120000_credits.sql")
    with engine.begin() as connection:
        connection.execute(text("insert into auth.users (id) values (gen_random_uuid())"))
        for migration in new_migrations:
            connection.exec_driver_sql(migration.read_text(encoding="utf-8"))
        balances = connection.execute(select(text("llm_credit, embedding_credit")).select_from(text("profiles"))).one()

    assert balances == (Decimal("1.40"), Decimal("1.40"))
