import pytest
from sqlalchemy import func, select

from app.core.ai.embeddings.base import EmbeddingError
from app.core.index_status import FAILED, READY
from app.core.models import Chunk, Course, Document
from evals.retrieval.memory import peak_memory_mb
from evals.shared import library as eval_library
from evals.shared.errors import EvalError
from evals.shared.library import index_library, open_library
from evals.tests.conftest import CELLS, DECK, SCAN
from tests.fakes import FakeEmbedder, fake_indexing_ai


class CountingEmbedder(FakeEmbedder):
    def __init__(self) -> None:
        super().__init__()
        self.embedded: list[str] = []

    def embed_documents(self, texts):
        self.embedded.extend(texts)
        return super().embed_documents(texts)


class DownEmbedder(FakeEmbedder):
    def embed_documents(self, texts):
        raise EmbeddingError("The embedding service is down.")


@pytest.fixture
def index(session, fake_storage, documents_folder):
    def run(embedder: FakeEmbedder, reindex: bool = False, max_usd: int = 1, parser: str = "pdfium"):
        library = open_library(session, parser, embedder)
        return library, index_library(session, library, fake_indexing_ai(embedder), max_usd, reindex)

    return run


def test_the_documents_are_indexed_in_one_course_of_one_user(session, index):
    library, indexed = index(FakeEmbedder())
    again, _ = index(FakeEmbedder())

    assert again.user_id == library.user_id
    assert session.scalar(select(func.count(Course.id)).where(Course.user_id == library.user_id)) == 1
    assert {document.title for document in library.documents.values()} == {CELLS, SCAN, DECK}
    assert [(document.file_name, document.pages) for document in indexed] == [(DECK, 2), (CELLS, 2), (SCAN, 1)]
    query = select(func.count(Chunk.id)).join(Document).where(Document.user_id == library.user_id)
    assert session.scalar(query) == 4


def test_each_embedding_model_gets_its_own_user(index):
    other = FakeEmbedder()
    other.model_name = "other-embedder"

    first, _ = index(FakeEmbedder())
    second, _ = index(other)

    assert first.user_id != second.user_id


def test_each_parser_gets_its_own_user(index):
    first, _ = index(FakeEmbedder())
    second, _ = index(FakeEmbedder(), parser="rapidocr")

    assert first.user_id != second.user_id


def test_a_document_that_fails_stays_failed_and_the_others_are_indexed(index):
    library, indexed = index(FakeEmbedder())

    assert library.documents[SCAN].index_status == FAILED
    assert library.documents[CELLS].index_status == library.documents[DECK].index_status == READY
    [failed] = [document for document in indexed if document.error is not None]
    assert failed.file_name == SCAN
    assert "No text could be found" in failed.error


def test_a_crash_fails_only_that_document(index, monkeypatch):
    real = eval_library.process_document

    def crash_on_cells(db, document, ai):
        if document.title == CELLS:
            raise RuntimeError("Parser crashed.")
        real(db, document, ai)

    monkeypatch.setattr(eval_library, "process_document", crash_on_cells)

    library, indexed = index(FakeEmbedder())

    assert library.documents[CELLS].index_error == eval_library.CRASHED_MESSAGE
    assert library.documents[DECK].index_status == READY
    assert {document.file_name for document in indexed if document.error} == {CELLS, SCAN}


def test_unchanged_documents_are_skipped(index):
    index(CountingEmbedder())
    embedder = CountingEmbedder()

    _, indexed = index(embedder)

    assert embedder.embedded == []
    assert {document.file_name for document in indexed if document.seconds is None} == {CELLS, DECK}


def test_a_changed_document_is_indexed_again(index, documents_folder):
    index(CountingEmbedder())
    (documents_folder / CELLS).write_bytes((documents_folder / CELLS).read_bytes().replace(b"lactate", b"ethanol"))
    embedder = CountingEmbedder()

    index(embedder)

    assert embedder.embedded == ["Glycolysis splits glucose.", "Fermentation makes ethanol."]


def test_every_document_is_indexed_again_when_asked(index):
    index(CountingEmbedder())
    embedder = CountingEmbedder()

    index(embedder, reindex=True)

    assert len(embedder.embedded) == 4


def test_an_embedding_outage_stops_the_run_and_the_next_one_finishes_it(index):
    with pytest.raises(EvalError, match="embedding service is down"):
        index(DownEmbedder())

    library, _ = index(FakeEmbedder())

    assert library.documents[DECK].index_status == READY


def test_peak_memory_is_a_plausible_size():
    assert 10 < peak_memory_mb() < 100_000
