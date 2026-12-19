import json
from uuid import UUID

import pytest

from app.core.ai.embeddings.base import EmbeddingError, embed_documents
from app.core.models import Document
from app.features.indexing import service
from app.features.indexing.processing import process_document
from app.features.indexing.worker import index_or_mark_failed
from tests.fakes import FakeEmbedder


class FailingEmbedder(FakeEmbedder):
    def embed_documents(self, texts: list[str]):
        raise EmbeddingError("Voyage is down.")


@pytest.fixture
def spans(langfuse_client, span_exporter):
    langfuse_client.flush()
    span_exporter.clear()

    def finished() -> list:
        langfuse_client.flush()
        return list(span_exporter.get_finished_spans())

    return finished


def attribute(span, name: str):
    value = span.attributes[f"langfuse.observation.{name}"]
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return value


def named(all_spans: list, name: str) -> list:
    return [span for span in all_spans if span.name == name]


def add_document(session, user_id: UUID, storage_key: str, size: int) -> Document:
    document = Document(
        user_id=user_id,
        title="cell notes.txt",
        display_name="cell notes.txt",
        file_type="text",
        file_size=size,
        storage_key=storage_key,
        upload_status="available",
        index_status="processing",
    )
    session.add(document)
    session.commit()
    return document


def test_embed_documents_records_chunks_tokens_and_cost(spans):
    embed_documents(FakeEmbedder(), ["a", "b", "c"])

    embedding = named(spans(), "embed-documents")[0]
    assert attribute(embedding, "type") == "embedding"
    assert attribute(embedding, "model.name") == "fake-embedder"
    assert attribute(embedding, "input") == {"chunks": 3}
    assert attribute(embedding, "output") == {"vectors": 3}
    assert attribute(embedding, "usage_details") == {"input": 30}
    assert attribute(embedding, "cost_details") == {"total": 0.0}


def test_embed_documents_records_errors_and_reraises(spans):
    with pytest.raises(EmbeddingError, match="Voyage is down."):
        embed_documents(FailingEmbedder(), ["a"])

    embedding = named(spans(), "embed-documents")[0]
    assert attribute(embedding, "level") == "ERROR"
    assert attribute(embedding, "status_message") == "Voyage is down."


def test_each_document_is_one_trace_with_a_span_per_batch(session, create_user, fake_storage, spans, monkeypatch):
    monkeypatch.setattr(service, "EMBEDDING_BATCH_SIZE", 1)
    user_id, _ = create_user()
    text = " ".join(f"word{index}" for index in range(1000))
    fake_storage["key"] = text.encode()
    document = add_document(session, user_id, "key", size=len(text))

    process_document(session, document, FakeEmbedder())

    all_spans = spans()
    root = named(all_spans, "index-document")[0]
    batches = named(all_spans, "embed-documents")
    assert root.parent is None
    assert root.attributes["langfuse.trace.name"] == "index-document"
    assert attribute(root, "input") == {
        "document_id": str(document.id),
        "title": "cell notes.txt",
        "file_type": "text",
    }
    assert root.attributes["user.id"] == str(user_id)
    assert len(batches) > 1
    assert all(batch.parent.span_id == root.context.span_id for batch in batches)
    assert attribute(root, "output") == {"chunks": len(batches), "tokens": 10 * len(batches)}
    read_step = named(all_spans, "read-file")[0]
    chunk_step = named(all_spans, "chunk-file")[0]
    assert read_step.parent.span_id == root.context.span_id
    assert chunk_step.parent.span_id == root.context.span_id
    assert attribute(read_step, "output") == {"bytes": len(text)}
    assert attribute(chunk_step, "output") == {"chunks": len(batches)}
    session.refresh(document)
    assert document.index_status == "ready"


def test_failed_indexing_marks_the_trace_as_an_error(session, create_user, fake_storage, spans):
    user_id, _ = create_user()
    fake_storage["key"] = b"Some text to index."
    document = add_document(session, user_id, "key", size=19)

    index_or_mark_failed(session, document, FailingEmbedder())

    root = named(spans(), "index-document")[0]
    assert attribute(root, "level") == "ERROR"
    assert attribute(root, "status_message") == "Voyage is down."
    session.refresh(document)
    assert document.index_status == "failed"


def test_process_document_reraises_embedding_errors(session, create_user, fake_storage, spans):
    user_id, _ = create_user()
    fake_storage["key"] = b"Some text to index."
    document = add_document(session, user_id, "key", size=19)

    with pytest.raises(EmbeddingError):
        process_document(session, document, FailingEmbedder())

    root = named(spans(), "index-document")[0]
    assert attribute(root, "level") == "ERROR"
    assert attribute(root, "status_message") == "Voyage is down."
