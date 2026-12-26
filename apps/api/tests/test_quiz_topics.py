import pytest

from app.core.models import Quiz
from app.core.search import dense_search, retrieval
from app.features.quizzes import topics
from tests.fakes import FakeQuizProvider, FakeReranker
from tests.quizzes import CHOICE_QUESTION, add_document, decide

TOPIC_PAGES = {3, 6, 9}


@pytest.fixture
def biology(reader):
    chunks = []
    for page in range(1, 11):
        subject = "Photosynthesis" if page in TOPIC_PAGES else "Bookbinding"
        chunks.append(({"kind": "pdf", "page": page}, f"{subject} on {page}. ".ljust(1_300, "x")))
    reader.document_id = add_document(reader.session, reader.user_id, chunks)
    return reader


@pytest.fixture
def keyword_only(monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "library_search_enabled", False)


def pages_sent(provider: FakeQuizProvider, call: int) -> list[int]:
    return [int(passage["text"].split()[2].strip(".")) for passage in provider.sent(call)["passages"]]


def test_only_matching_text_is_used_until_it_runs_out(biology, fake_quiz_ai, keyword_only):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    quiz = biology.start(topic="photosynthesis").json()
    for _ in range(3):
        biology.close_question(quiz["id"])
        quiz = biology.next(quiz["id"]).json()

    assert quiz["topic"] == "photosynthesis"
    assert {page for call in range(3) for page in pages_sent(provider, call)} == TOPIC_PAGES
    assert len(provider.requests) == 3
    assert quiz["notice"] == "I don't have enough info for another question."
    assert provider.sent(0)["topic"] == "photosynthesis"


def test_the_best_match_comes_first(biology, fake_quiz_ai, monkeypatch):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    monkeypatch.setattr(topics, "find_chunk_indexes", lambda db, passages: [8, 2, 5])

    quiz = biology.start(topic="photosynthesis").json()
    biology.close_question(quiz["id"])
    biology.next(quiz["id"])

    assert [pages_sent(provider, call) for call in (0, 1)] == [[9], [3]]


def test_a_match_can_be_read_with_the_text_around_it(biology, fake_quiz_ai, keyword_only):
    provider = fake_quiz_ai(FakeQuizProvider([decide("look_ahead"), CHOICE_QUESTION]))

    biology.start(topic="photosynthesis")

    [page] = pages_sent(provider, 0)
    assert pages_sent(provider, 1) == [page, page + 1]


def test_a_topic_stays_inside_the_page_range(biology, fake_quiz_ai, keyword_only):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    biology.start(topic="photosynthesis", pages={"start": 5, "end": 7})

    assert pages_sent(provider, 0) == [6]


def test_a_range_without_matches_is_read_in_order(biology, fake_quiz_ai, keyword_only):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    biology.start(topic="photosynthesis", pages={"start": 1, "end": 2})

    assert pages_sent(provider, 0) == [1]


def test_a_topic_that_is_not_there_makes_no_model_call(biology, fake_quiz_ai, keyword_only):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    quiz = biology.start(topic="volcanoes").json()

    assert quiz["notice"] == "I couldn't find enough about volcanoes to make a quiz."
    assert provider.requests == []


def test_an_off_topic_match_ends_after_six_calls(biology, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([decide("give_up")]))

    quiz = biology.start(topic="volcanoes").json()

    assert quiz["questions"] == []
    assert len(provider.requests) == 6


def test_hybrid_search_reranks_only_this_document(biology, fake_quiz_ai):
    add_document(biology.session, biology.user_id, [({"kind": "pdf", "page": 1}, "Photosynthesis elsewhere")])
    reranker = FakeReranker()
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]), reranker=reranker)

    biology.start(topic="photosynthesis")

    query, documents = reranker.calls[0]
    assert query == "photosynthesis"
    assert not any("elsewhere" in document for document in documents)


def test_a_failed_search_saves_nothing(biology, fake_quiz_ai, monkeypatch):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    monkeypatch.setattr(retrieval, "keyword_search", lambda *arguments: [])
    unavailable = ([], dense_search.SEARCH_UNAVAILABLE_NOTICE)
    monkeypatch.setattr(retrieval, "dense_search", lambda *arguments: unavailable)
    message_id = biology.request(topic="photosynthesis")

    response = biology.create(message_id)

    assert response.status_code == 503
    assert response.json()["detail"] == "This document couldn't be searched right now. Try again."
    assert biology.count(Quiz) == 0
