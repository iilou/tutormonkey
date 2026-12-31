import pytest

from app.core.models import Chunk
from app.core.search.retrieval import FINAL_LIMIT
from tests.fakes import FakeChatProvider, FakeEmbedder, understands, vector_pointing_at
from tests.test_chat import ask
from tests.test_chat_scope import evidence_texts


@pytest.fixture
def add_chunks(session):
    def add(document: dict, *texts: str, figure: str | None = None, start: int = 0) -> None:
        for index, text in enumerate(texts, start=start):
            session.add(
                Chunk(
                    document_id=document["id"],
                    chunk_index=index,
                    text=text,
                    embedding=vector_pointing_at(3),
                    embedding_model=FakeEmbedder.model_name,
                    location={"kind": "pdf", "page": index + 1},
                    figure_number=figure,
                )
            )
        session.commit()

    return add


@pytest.fixture
def evidence_for(client, conversation, fake_ai):
    def search(question: str, query: str = "rewritten query", scope: str = "global") -> list[str]:
        provider = fake_ai(FakeChatProvider(["OK"]), FakeEmbedder(query_position=3), rewriter=understands(query))
        assert ask(client, conversation, question=question, scope=scope).status_code == 200
        return evidence_texts(provider)

    return search


@pytest.mark.parametrize("question", ["what does fig 9.13 show?", "explain Figure 9-13", "and fig. 9.13b?"])
def test_a_named_figure_comes_first_and_search_fills_the_rest(conversation, add_chunks, evidence_for, question):
    add_chunks(conversation["document"], *[f"Text {number}" for number in range(6)])
    add_chunks(conversation["document"], "Figure 9.13 Dimers", figure="9.13", start=6)

    texts = evidence_for(question)

    assert texts[0] == "Figure 9.13 Dimers"
    assert len(texts) == len(set(texts)) == FINAL_LIMIT


def test_the_rewritten_query_can_name_the_figure(conversation, add_chunks, evidence_for):
    add_chunks(conversation["document"], "Text one", "Text two")
    add_chunks(conversation["document"], "Figure 9.13 Dimers", figure="9.13", start=2)

    assert evidence_for("explain that figure again", query="what figure 9.13 shows")[0] == "Figure 9.13 Dimers"


def test_a_part_with_its_own_number_beats_the_whole_figure(conversation, add_chunks, evidence_for):
    add_chunks(conversation["document"], "Figure 3", figure="3")
    add_chunks(conversation["document"], "Figure 3b", figure="3b", start=1)

    assert evidence_for("what is in fig 3b")[0] == "Figure 3b"


def test_the_open_document_is_checked_before_the_others(conversation, upload_document, add_chunks, evidence_for):
    other = upload_document(conversation["headers"])
    add_chunks(other, "Other figure 1", figure="1")
    add_chunks(other, "Other figure 2", figure="2", start=1)
    add_chunks(conversation["document"], "Open figure 1", figure="1")

    assert evidence_for("fig 1")[0] == "Open figure 1"
    assert evidence_for("fig 2")[0] == "Other figure 2"


def test_a_figure_outside_the_scope_is_not_used(conversation, upload_document, add_chunks, evidence_for):
    other = upload_document(conversation["headers"])
    add_chunks(other, "Other figure 2", figure="2")
    add_chunks(conversation["document"], "Text")

    assert evidence_for("fig 2", scope="document") == ["Text"]
    assert evidence_for("fig 2", scope="course") == ["Text"]


def test_another_users_figure_is_never_found(conversation, create_user, upload_document, add_chunks, evidence_for):
    _, headers = create_user()
    add_chunks(upload_document(headers), "Someone else's figure", figure="9.13")
    add_chunks(conversation["document"], "Text")

    assert evidence_for("what does fig 9.13 show?") == ["Text"]


def test_an_unknown_figure_number_searches_as_usual(conversation, add_chunks, evidence_for):
    add_chunks(conversation["document"], "Text")
    add_chunks(conversation["document"], "Figure 9.1", figure="9.1", start=1)

    assert sorted(evidence_for("what does fig 9.13 show?")) == ["Figure 9.1", "Text"]
