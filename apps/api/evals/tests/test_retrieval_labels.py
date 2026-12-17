import pytest

from app.core.models import Chunk
from evals.retrieval.labels import LabelError, resolve_grades
from tests.fakes import FakeEmbedder, vector_pointing_at

FIRST_HALF = "Intro words. The key fact is that enzymes speed"
SECOND_HALF = "speed up reactions a lot. Outro words."
STRADDLING_SPAN = "the key fact is that enzymes speed up reactions a lot."


@pytest.fixture
def eval_library(session, create_user, upload_document):
    user_id, headers = create_user()
    document = upload_document(headers, title="enzymes.txt", content=b"Enzymes.")
    chunk_index = 0

    def add(text: str, page: int | None = None, owner_document: dict | None = None) -> Chunk:
        nonlocal chunk_index
        location = {"kind": "text", "start": 0, "end": len(text)}
        if page is not None:
            location = {"kind": "pdf", "page": page}
        chunk = Chunk(
            document_id=(owner_document or document)["id"],
            chunk_index=chunk_index,
            text=text,
            embedding=vector_pointing_at(0),
            embedding_model=FakeEmbedder.model_name,
            location=location,
        )
        chunk_index += 1
        session.add(chunk)
        session.commit()
        return chunk

    return {"user_id": user_id, "add": add, "create_user": create_user, "upload": upload_document}


def question(*spans: dict) -> dict:
    return {"id": "q001", "spans": list(spans)}


def span(text: str, grade: int = 2, page: int | None = None, document: str = "enzymes.txt") -> dict:
    return {"document": document, "page": page, "quote": text, "text": text, "grade": grade}


def resolve(session, eval_library, rows) -> dict:
    return resolve_grades(session, eval_library["user_id"], rows, FakeEmbedder.model_name)


def test_a_straddling_span_grades_the_chunk_holding_most_of_it(session, eval_library):
    first = eval_library["add"](FIRST_HALF)
    eval_library["add"](SECOND_HALF)

    grades = resolve(session, eval_library, [question(span(STRADDLING_SPAN))])

    assert grades == {"q001": {first.id: 2}}


def test_a_chunk_takes_the_highest_grade_of_its_spans(session, eval_library):
    chunk = eval_library["add"]("Enzymes are proteins. They lower activation energy.")

    rows = [question(span("enzymes are proteins.", grade=1), span("they lower activation energy.", grade=2))]
    grades = resolve(session, eval_library, rows)

    assert grades == {"q001": {chunk.id: 2}}


def test_pdf_spans_only_match_chunks_on_their_page(session, eval_library):
    eval_library["add"]("Enzymes are proteins.", page=1)
    on_page_two = eval_library["add"]("Enzymes are proteins.", page=2)

    grades = resolve(session, eval_library, [question(span("enzymes are proteins.", page=2))])

    assert grades == {"q001": {on_page_two.id: 2}}


def test_another_users_chunks_are_ignored(session, eval_library):
    _, other_headers = eval_library["create_user"]()
    other_document = eval_library["upload"](other_headers, title="enzymes.txt", content=b"Enzymes.")
    eval_library["add"]("Enzymes are proteins.", owner_document=other_document)

    with pytest.raises(LabelError, match="q001  enzymes.txt"):
        resolve(session, eval_library, [question(span("enzymes are proteins."))])


def test_an_unheld_span_fails(session, eval_library):
    eval_library["add"]("Something else entirely.")

    with pytest.raises(LabelError, match="aren't held by any chunk"):
        resolve(session, eval_library, [question(span("enzymes are proteins."))])
