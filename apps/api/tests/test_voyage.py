import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import text

from app.core.chat_models import DEFAULT_CHAT_MODEL
from app.core.config import Settings
from app.integrations.voyage import Voyage
from app.repositories.chat_usage_repository import ChatUsageRepository
from app.repositories.ingestion_repository import IngestionRepository
from app.services.retrieval_budget import RetrievalBudgetExceeded, charge_ingestion, charge_query


def test_voyage_document_query_and_reranking_use_metered_requests():
    seen = []
    reserved = []
    actual = []

    def charge(amount):
        reserved.append(amount)
        return actual.append

    def respond(request):
        body = json.loads(request.content)
        seen.append((request.url.path, body))
        data = [{"index": 0, "embedding": [1.0] * 1024}] if "input" in body else [
            {"index": 1, "relevance_score": 0.9}, {"index": 0, "relevance_score": 0.1},
        ]
        return httpx.Response(200, json={"model": body["model"], "data": data, "usage": {"total_tokens": 10}})

    with httpx.Client(base_url="https://api.voyageai.com/v1/", transport=httpx.MockTransport(respond)) as client:
        voyage = Voyage(client, charge)
        assert len(voyage.embed(["first"])[0]) == 1024
        voyage.embed(["question"], input_type="query")
        assert voyage.rerank("question", ["first", "second"], 2) == [1, 0]
    assert [path for path, _ in seen] == ["/v1/embeddings", "/v1/embeddings", "/v1/rerank"]
    assert [seen[i][1]["input_type"] for i in (0, 1)] == ["document", "query"]
    assert all(seen[i][1]["output_dimension"] == 1024 for i in (0, 1))
    assert seen[2][1]["model"] == "rerank-3"
    assert actual == [Decimal("0.0000002"), Decimal("0.0000002"), Decimal("0.0000005")]
    assert all(maximum > settled for maximum, settled in zip(reserved, actual, strict=True))


def test_ingestion_and_query_caps_keep_separate_balances(database, document_api):
    owner = uuid4()
    now = datetime.now(UTC)
    database.execute(text("insert into auth.users values (:owner)"), {"owner": owner})
    settings = Settings(chat_daily_user_limit_usd=Decimal("1"), chat_global_limit_usd=Decimal("1"))
    with document_api.begin() as session:
        usage = ChatUsageRepository(session)
        request = usage.insert_reservation(
            owner, uuid4(), DEFAULT_CHAT_MODEL, prompt_version="test", reserved_cost=Decimal("0.6"),
            now=now, expires_at=now + timedelta(minutes=2),
        )
        request_id = request.id
        usage.add_daily_usage(owner, now.date(), now).reserved_cost = Decimal("0.6")
    settle_embedding = charge_query(document_api, settings, request_id, Decimal("0.2"))
    with pytest.raises(RetrievalBudgetExceeded):
        charge_query(document_api, settings, request_id, Decimal("0.21"))
    settle_embedding(Decimal("0.1"))
    settle_rerank = charge_query(document_api, settings, request_id, Decimal("0.3"))
    settle_rerank(Decimal("0.2"))
    assert database.scalar(text("select spent_cost from public.daily_usage")) == Decimal("0.3")
    settle_ingestion = charge_ingestion(document_api, Decimal("0.5"), Decimal("0.5"))
    with pytest.raises(RetrievalBudgetExceeded):
        charge_ingestion(document_api, Decimal("0.5"), Decimal("0.01"))
    settle_ingestion(Decimal("0.4"))
    assert database.scalar(text("select committed_cost from public.ingestion_usage")) == Decimal("0.4")
    assert database.scalar(text("select spent_cost from public.daily_usage")) == Decimal("0.3")


def test_voyage_replacement_keeps_qwen_active_and_queues_once(database, document_api):
    owner = uuid4()
    database.execute(text("insert into auth.users values (:owner)"), {"owner": owner})
    document = database.scalar(text("""
        insert into public.documents (user_id, title, file_type, file_size, storage_key, upload_status)
        values (:owner, 'Notes', 'text', 5, 'fixture', 'available') returning id
    """), {"owner": owner})
    index = database.scalar(text("""
        insert into public.document_indexes (document_id, version, status, embedding_model)
        values (:id, 1, 'ready', 'qwen3-embedding:0.6b@fixture') returning id
    """), {"id": document})
    database.execute(text("update public.documents set active_index_id = :index"), {"index": index})
    for _ in range(2):
        with document_api.begin() as session:
            IngestionRepository(session).queue_model_replacements("voyage-4-lite", limit=20)
    assert database.scalar(text("select active_index_id from public.documents")) == index
    assert database.scalar(text("select count(*) from public.ingestion_jobs")) == 1
