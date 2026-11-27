import json
from dataclasses import replace
from decimal import Decimal
from os import environ
from uuid import uuid4

import pytest
import httpx
from pydantic import SecretStr
from sqlalchemy import text

from app.core.chat_models import DEFAULT_CHAT_MODEL, OLLAMA_CHAT_MODEL
from app.integrations.chat_provider import ProviderFinished, ProviderUsage, TextDelta
from app.integrations.ollama_embeddings import EmbeddingUnavailable, OllamaEmbeddings, local_embedding_client
from app.repositories.retrieval_repository import RetrievalRepository
from app.schemas.chat_prompt import ChatPromptInput
from app.schemas.reader_context import TextSource
from app.schemas.retrieval import EvidencePassage
from app.services.chat_prompt import add_library_evidence, build_prompt
from app.services import retrieval
from app.services.retrieval import reciprocal_rank_fusion, rerank_by_local_coverage, retrieve_evidence


@pytest.fixture
def library(database, document_api):
    owner, other = uuid4(), uuid4()
    database.execute(text("insert into auth.users values (:owner), (:other)"), {"owner": owner, "other": other})

    def add(person, title, *, status="available"):
        return database.scalar(text("""
            insert into public.documents (user_id, title, file_type, file_size, storage_key, upload_status)
            values (:person, :title, 'text', 300, :title, :status) returning id
        """), {"person": person, "title": title, "status": status})

    def index(document, content, *, model="fixture-model", version=1, active=True):
        idx = database.scalar(text("""
            insert into public.document_indexes (document_id, version, status, embedding_model)
            values (:document, :version, 'ready', :model) returning id
        """), {"document": document, "version": version, "model": model})
        database.execute(text("""
            insert into public.document_chunks (index_id, chunk_index, content, embedding, source_location)
            values (:idx, 0, :content, cast('[1,0]' as extensions.vector), cast(:location as jsonb))
        """), {"idx": idx, "content": content, "location": json.dumps({"kind": "text", "start": 0, "end": 20})})
        if active:
            database.execute(text("""
                update public.documents set active_index_id = :idx where id = :document
            """), {"idx": idx, "document": document})

    current = add(owner, "Current notes")
    source = add(owner, "Greenhouse manual")
    index(source, "The zephyr valve regulates water.")
    index(source, "The zephyr valve inactive index.", active=False, version=2)
    index(add(other, "Another account"), "The zephyr valve foreign evidence.")
    index(add(owner, "Deleting", status="deleting"), "The zephyr valve removed evidence.")
    conversation = database.scalar(text("""
        insert into public.conversations (document_id, title)
        values (:document, 'Questions') returning id
    """), {"document": current})
    return owner, source, current, conversation


def test_fusion_favors_passages_present_in_both_lists_and_reranks_locally():
    first = EvidencePassage(uuid4(), uuid4(), uuid4(), "first", TextSource(kind="text", start=0, end=1), "valve", 1)
    second = replace(first, chunk_id=uuid4(), content="valve water control")
    third = replace(first, chunk_id=uuid4(), content="pump")
    fused = reciprocal_rank_fusion([first, second], [third, first])
    assert fused[0].chunk_id == first.chunk_id
    assert [row.chunk_id for row in rerank_by_local_coverage("Which valve controls water?", fused)][:2] == [
        second.chunk_id, first.chunk_id,
    ]


def test_semantic_and_keyword_search_only_owned_active_indexes(document_api, library, monkeypatch):
    owner, source, _, _ = library
    with document_api() as session:
        dense = RetrievalRepository(session, owner).dense("fixture-model", [1, 0], 5)
        assert [row.document_id for row in dense] == [source]
        assert dense[0].score == 1
        assert RetrievalRepository(session, owner).dense("different-model", [1, 0], 5) == []
        assert RetrievalRepository(session, owner).dense("fixture-model", [1, 0, 0], 5) == []
    lexical = retrieve_evidence(document_api, owner, "What does the zephyr valve do?", mode="lexical")
    assert [row.document_id for row in lexical.evidence] == [source]
    bm25 = retrieve_evidence(document_api, owner, "What does the zephyr valve do?", mode="bm25")
    assert [row.document_id for row in bm25.evidence] == [source]
    assert bm25.evidence[0].score > 0

    class Unavailable:
        def __init__(self, client):
            pass

        def identity(self):
            raise EmbeddingUnavailable()

    monkeypatch.setattr(retrieval, "OllamaEmbeddings", Unavailable)
    fallback = retrieve_evidence(document_api, owner, "zephyr valve")
    assert fallback.evidence == lexical.evidence
    assert "keyword search" in fallback.notice
    empty = retrieve_evidence(document_api, owner, "unrelated", mode="lexical")
    assert not empty.evidence
    assert "No matching" in empty.notice
    prompt = build_prompt(ChatPromptInput(question="zephyr valve"), (), file_type="text", file_size=300)
    unchanged, source_ids = add_library_evidence(
        prompt, lexical.evidence, input_limit=prompt.estimated_input_tokens,
    )
    assert unchanged is prompt
    assert not source_ids


def test_dense_search_uses_the_same_local_model_as_the_index(database, document_api, library):
    if not environ.get("TEST_LOCAL_EMBEDDINGS"):
        pytest.skip("Set TEST_LOCAL_EMBEDDINGS for the local semantic retrieval test")
    owner, source, _, _ = library
    with local_embedding_client() as client:
        embeddings = OllamaEmbeddings(client)
        model = embeddings.identity()
        vector = embeddings.embed(["The zephyr valve regulates water."])[0]
    database.execute(text("""
        update public.document_indexes set embedding_model = :model
        where id = (select active_index_id from public.documents where id = :source)
    """), {"model": model, "source": source})
    database.execute(text("""
        update public.document_chunks set embedding = cast(:vector as extensions.vector)
        where index_id = (select active_index_id from public.documents where id = :source)
    """), {"vector": json.dumps(vector), "source": source})
    result = retrieve_evidence(document_api, owner, "Which device controls the water?")
    assert result.notice is None
    assert [passage.document_id for passage in result.evidence] == [source]


@pytest.mark.anyio
async def test_production_stream_uses_voyage_and_charges_the_existing_query_balance(
    client, api, credentials, library, database, monkeypatch,
):
    owner, source, _, conversation = library
    vector = [1, *([0] * 1023)]
    index = database.scalar(text("select active_index_id from public.documents where id = :id"), {"id": source})
    database.execute(text("update public.document_indexes set embedding_model = 'voyage-4-lite' where id = :id"),
                     {"id": index})
    database.execute(text("""
        update public.document_chunks set embedding = cast(:vector as extensions.vector) where index_id = :id
    """), {"id": index, "vector": json.dumps(vector)})
    database.execute(text("""
        insert into public.document_chunks (index_id, chunk_index, content, embedding, source_location)
        values (:id, 1, 'Water flows to tray B.', cast(:vector as extensions.vector),
            jsonb_build_object('kind', 'text', 'start', 33, 'end', 55))
    """), {"id": index, "vector": json.dumps(vector)})
    seen = []

    def respond(request):
        body = json.loads(request.content)
        seen.append(body["model"])
        data = [{"index": 0, "embedding": vector}] if "input" in body else [
            {"index": 1, "relevance_score": 0.8}, {"index": 0, "relevance_score": 0.2},
        ]
        return httpx.Response(200, json={"model": body["model"], "data": data, "usage": {"total_tokens": 10}})

    def voyage_client(key, *, timeout):
        assert key == "fixture-key"
        return httpx.Client(base_url="https://api.voyageai.com/v1/", transport=httpx.MockTransport(respond))

    def local_disabled(**kwargs):
        raise AssertionError("Production must not invoke Ollama.")

    class Provider:
        async def stream(self, request):
            evidence = json.loads(request.messages[-1].content)["library_evidence"]
            assert [item["text"] for item in evidence] == ["Water flows to tray B.", "The zephyr valve regulates water."]
            yield TextDelta("Water flows to tray B.")
            yield ProviderFinished("completed", ProviderUsage(0, 0))

    monkeypatch.setattr(retrieval, "voyage_client", voyage_client)
    monkeypatch.setattr(retrieval, "local_embedding_client", local_disabled)
    api.state.settings = api.state.settings.model_copy(update={
        "app_environment": "production", "voyage_api_key": SecretStr("fixture-key"),
        "chat_enable_hosted_library_evidence": True,
        "chat_daily_user_limit_usd": Decimal(1), "chat_global_limit_usd": Decimal(1),
    })
    api.state.chat_providers = {DEFAULT_CHAT_MODEL.provider_key: Provider()}
    headers = {**credentials(owner), "Idempotency-Key": str(uuid4())}
    path = f"/conversations/{conversation}/messages/stream"
    body = {"model": DEFAULT_CHAT_MODEL.id, "question": "Where does the water go?"}
    response = await client.post(path, headers=headers, json=body)
    assert "Water flows to tray B." in response.text
    assert "event: error" not in response.text
    assert seen == ["voyage-4-lite", "rerank-3"]
    assert database.scalar(text("select spent_cost from public.daily_usage")) == Decimal("0.0000007")
    assert (await client.post(path, headers=headers, json=body)).status_code == 200
    assert seen == ["voyage-4-lite", "rerank-3"]


@pytest.mark.anyio
@pytest.mark.parametrize("delete_conversation_first", [False, True])
async def test_stream_uses_library_evidence_locally_and_cleans_up_dependencies(
    client, api, credentials, library, database, monkeypatch, delete_conversation_first,
):
    owner, source, current, conversation = library

    class LocalEmbeddings:
        def __init__(self, client):
            pass

        def identity(self):
            return "fixture-model"

        def embed(self, inputs):
            assert "zephyr" in inputs[0]
            return [[1, 0]]

    class Provider:
        def __init__(self):
            self.requests = []

        async def stream(self, request):
            self.requests.append(request)
            yield TextDelta("The zephyr valve regulates water.")
            if "library_evidence" in request.messages[-1].content:
                yield TextDelta(" [[")
                yield TextDelta("S1]")
                yield TextDelta("] [[S9]]")
            yield ProviderFinished("completed", ProviderUsage(150, 12))

    class Storage:
        def delete(self, key):
            assert key == "Greenhouse manual"

    monkeypatch.setattr(retrieval, "OllamaEmbeddings", LocalEmbeddings)
    api.state.settings = api.state.settings.model_copy(update={
        "app_environment": "development", "chat_enable_ollama": True,
        "chat_daily_user_limit_usd": Decimal(1), "chat_global_limit_usd": Decimal(1),
    })
    local, hosted = Provider(), Provider()
    api.state.chat_providers = {OLLAMA_CHAT_MODEL.provider_key: local, DEFAULT_CHAT_MODEL.provider_key: hosted}
    api.state.object_storage = Storage()
    path = f"/conversations/{conversation}/messages"
    authorization = credentials(owner)
    body = {
        "model": OLLAMA_CHAT_MODEL.id, "question": "What does the zephyr valve do?",
        "current": {"kind": "text", "start": 0, "end": 5, "text": "Notes"},
    }
    token = str(uuid4())
    response = await client.post(f"{path}/stream", headers={**authorization, "Idempotency-Key": token}, json=body)
    assert response.status_code == 200
    assert "event: done" in response.text
    assert "S9" not in response.text
    stream_citations = next(
        json.loads(frame.split("\n", 1)[1].removeprefix("data: "))["citations"]
        for frame in response.text.strip().split("\n\n") if frame.startswith("event: citations\n")
    )
    assert len(stream_citations) == 1
    assert stream_citations[0]["document_id"] == str(source)
    assert "insufficient for a document-specific question" in local.requests[0].instructions
    prompt = json.loads(local.requests[0].messages[-1].content)
    assert prompt["document_passages"][0]["text"] == "Notes"
    assert prompt["library_evidence"] == [{
        "source_id": "S1", "document": "Greenhouse manual", "location": {"kind": "text", "start": 0, "end": 20},
        "text": "The zephyr valve regulates water.",
    }]
    replay = await client.post(f"{path}/stream", headers={**authorization, "Idempotency-Key": token}, json=body)
    assert replay.status_code == 200
    assert len(local.requests) == 1
    message = database.execute(text("""
        select msg.id, msg.evidence_document_ids, req.prompt_version
        from public.messages as msg join public.ai_requests as req on req.message_id = msg.id
    """)).one()
    assert message[1:] == ([source], "library-evidence-v2")
    history = (await client.get(path, headers=authorization)).json()
    assert history[-1]["citations"] == stream_citations
    assert history[-1]["content"].strip() == "The zephyr valve regulates water. [S1]"
    saved = await client.post(
        f"/documents/{current}/annotations", headers=authorization, json={"message_id": str(message[0])},
    )
    assert saved.status_code == 201
    assert saved.json()["citations"] == stream_citations
    new_index = database.scalar(text("""
        insert into public.document_indexes (document_id, version, status, embedding_model)
        values (:doc, 3, 'ready', 'fixture-model') returning id
    """), {"doc": source})
    database.execute(text("update public.documents set active_index_id = :index where id = :doc"),
                     {"index": new_index, "doc": source})
    database.execute(text("delete from public.document_indexes where id = :index"),
                     {"index": stream_citations[0]["index_id"]})

    hosted_response = await client.post(
        f"{path}/stream", headers={**authorization, "Idempotency-Key": str(uuid4())},
        json={**body, "model": DEFAULT_CHAT_MODEL.id},
    )
    assert hosted_response.status_code == 200
    assert len(hosted.requests[0].messages) == 1
    assert "library_evidence" not in json.loads(hosted.requests[0].messages[-1].content)
    if delete_conversation_first:
        assert (await client.delete(f"/conversations/{conversation}", headers=authorization)).status_code == 204
    annotations = (await client.get(f"/documents/{current}/annotations", headers=authorization)).json()
    assert annotations[0]["citations"] == stream_citations
    if delete_conversation_first:
        assert annotations[0]["message_id"] is None
    assert (await client.delete(f"/documents/{source}", headers=authorization)).status_code == 204
    assert database.scalar(text("select count(*) from public.annotations")) == 0
    assert database.scalar(text("select count(*) from public.messages where id = :id"), {"id": message[0]}) == 0
    assert database.scalar(text("select count(*) from public.ai_requests")) == 2
    if delete_conversation_first:
        return
    contextual = await client.post(
        f"{path}/stream", headers={**authorization, "Idempotency-Key": str(uuid4())}, json=body,
    )
    assert "event: notice" in contextual.text
    assert "No library indexes are ready" in contextual.text
    assert "event: done" in contextual.text
    assert "library_evidence" not in json.loads(local.requests[-1].messages[-1].content)


@pytest.mark.anyio
async def test_source_deleted_during_generation_does_not_publish_citations(
    client, api, credentials, library, database, monkeypatch,
):
    from app.services import chat_stream

    owner, source, _, conversation = library
    authorization = credentials(owner)

    class Storage:
        def delete(self, key):
            assert key == "Greenhouse manual"

    class Provider:
        async def stream(self, request):
            yield TextDelta("Supported claim [[S1]].")
            deleted = await client.delete(f"/documents/{source}", headers=authorization)
            assert deleted.status_code == 204
            yield ProviderFinished("completed", ProviderUsage(150, 12))

    def lexical(sessions, settings, request_id, user_id, question):
        return retrieve_evidence(sessions, user_id, question, mode="lexical")

    monkeypatch.setattr(chat_stream, "retrieve_chat_evidence", lexical)
    api.state.settings = api.state.settings.model_copy(update={
        "app_environment": "development", "chat_enable_ollama": True,
    })
    api.state.chat_providers = {OLLAMA_CHAT_MODEL.provider_key: Provider()}
    api.state.object_storage = Storage()
    response = await client.post(
        f"/conversations/{conversation}/messages/stream",
        headers={**authorization, "Idempotency-Key": str(uuid4())},
        json={"model": OLLAMA_CHAT_MODEL.id, "question": "zephyr valve"},
    )
    assert response.status_code == 200
    assert "event: citations" not in response.text
    assert database.scalar(text("select count(*) from public.messages where role = 'assistant'")) == 0
    assert database.scalar(text("select status from public.ai_requests")) == "interrupted"
