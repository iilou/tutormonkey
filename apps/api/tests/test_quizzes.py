import json
from uuid import UUID, uuid4

import pytest

from app.core.models import Conversation, Message, Quiz
from tests.fakes import FakeQuizProvider
from tests.quizzes import CHOICE_QUESTION, SHORT_QUESTION, add_document, book_chunks, decide, slide_chunks

NOT_ENOUGH = "I don't have enough info to make a quiz."


def test_starting_returns_the_first_question(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    response = reader.start()

    assert response.status_code == 200, response.text
    quiz = response.json()
    assert quiz["document_id"] == str(reader.document_id)
    assert quiz["document_name"] == "Biology notes.pdf"
    assert quiz["file_type"] == "pdf"
    assert quiz["pages"] is None
    assert quiz["exhausted_at"] is None
    assert quiz["notice"] is None
    assert quiz["summary"] == {"correct": 0, "partial": 0, "incorrect": 0, "missed": []}
    assert len(quiz["questions"]) == 1
    question = quiz["questions"][0]
    assert question["kind"] == "multiple_choice"
    assert question["question"] == CHOICE_QUESTION["question"]
    assert [option["id"] for option in question["options"]] == ["A", "B", "C", "D"]
    assert question["status"] == "open"


@pytest.mark.parametrize("reply", [CHOICE_QUESTION, SHORT_QUESTION])
def test_an_open_question_hides_its_answers(reader, fake_quiz_ai, reply):
    fake_quiz_ai(FakeQuizProvider([reply]))

    response = reader.start()

    question = response.json()["questions"][0]
    assert question["result"] is None
    assert question["verdict"] is None
    body = json.dumps(response.json())
    for secret in ["goes to the parent", "Splits keep it even", "correct_option", "part 0"]:
        assert secret not in body


def test_the_given_conversation_is_used(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    conversation_id = reader.add_conversation()

    quiz = reader.start(conversation_id=conversation_id).json()

    assert quiz["conversation_id"] == conversation_id
    assert reader.count(Conversation) == 1


def test_a_blank_deck_makes_no_model_call(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.document_id = add_document(reader.session, reader.user_id, [], title="Deck.pptx", file_type="slides")

    quiz = reader.start().json()

    assert quiz["notice"] == NOT_ENOUGH
    assert provider.requests == []


def test_a_document_being_indexed_is_refused(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.document_id = add_document(reader.session, reader.user_id, book_chunks(3), index_status="processing")

    response = reader.start()

    assert response.status_code == 409
    assert reader.count(Quiz) == 0
    assert response.json()["detail"] == "This document isn't indexed yet."
    assert provider.requests == []


def test_an_unavailable_model_is_refused(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    response = reader.start(model="claude-haiku-5-5")

    assert response.status_code == 422
    assert response.json()["detail"] == "Choose an available model."


def test_pages_are_used_as_the_scope(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    quiz = reader.start(pages={"start": 18, "end": 99}).json()

    assert quiz["pages"] == {"start": 18, "end": 20}
    assert [passage["text"].split()[1] for passage in provider.sent(0)["passages"]] == ["18", "19", "20"]


def test_slides_can_be_quizzed(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.document_id = add_document(
        reader.session, reader.user_id, slide_chunks(5), title="Deck.pptx", file_type="slides"
    )

    assert reader.start().json()["file_type"] == "slides"


@pytest.mark.parametrize("model", ["document", "conversation"])
def test_deleting_things_while_a_question_is_written_is_a_404(reader, fake_quiz_ai, model):
    conversation_id = reader.add_conversation()
    paths = {
        "document": f"/documents/{reader.document_id}?confirm_emptied=true",
        "conversation": f"/conversations/{conversation_id}",
    }

    def delete(request):
        assert reader.client.delete(paths[model], headers=reader.headers).status_code == 204

    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION], on_call=delete))

    assert reader.start(conversation_id=conversation_id).status_code == 404


def test_next_returns_the_open_question_without_a_model_call(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()

    response = reader.next(quiz["id"])

    assert response.json() == quiz
    assert len(provider.requests) == 1


def test_next_writes_a_new_question_from_unused_text(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION, SHORT_QUESTION]))
    quiz = reader.start().json()
    reader.close_question(quiz["id"])

    updated = reader.next(quiz["id"]).json()

    assert [question["position"] for question in updated["questions"]] == [0, 1]
    first = {passage["text"] for passage in provider.sent(0)["passages"]}
    second = {passage["text"] for passage in provider.sent(1)["passages"]}
    assert not first & second
    assert provider.sent(1)["earlier_questions"] == [
        {"kind": "multiple_choice", "question": CHOICE_QUESTION["question"]}
    ]


def test_a_racing_next_returns_the_question_that_won(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()
    reader.close_question(quiz["id"])

    def win_the_race(request):
        provider.on_call = None
        assert reader.next(quiz["id"]).status_code == 200

    provider.on_call = win_the_race

    response = reader.next(quiz["id"])

    assert response.status_code == 200
    assert len(response.json()["questions"]) == 2


def test_running_out_is_remembered(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION, decide("give_up")]))
    quiz = reader.start(pages={"start": 1, "end": 3}).json()
    reader.close_question(quiz["id"])

    finished = reader.next(quiz["id"]).json()

    assert finished["exhausted_at"] is not None
    assert finished["notice"] == "I don't have enough info for another question."
    assert reader.list(quiz["conversation_id"]).json() == [finished]
    refused = reader.next(quiz["id"])
    assert refused.status_code == 409
    assert refused.json()["detail"] == "This quiz has no more questions."


def test_quizzes_are_listed_oldest_first(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    conversation_id = reader.add_conversation()
    started = [reader.start(conversation_id=conversation_id).json()["id"] for _ in range(3)]

    listed = reader.list(conversation_id).json()

    assert [quiz["id"] for quiz in listed] == started
    assert all(len(quiz["questions"]) == 1 for quiz in listed)


def test_quiz_calls_share_the_chat_rate_limit(reader, fake_quiz_ai, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "chat_requests_per_minute", 1)
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    quiz = reader.start().json()

    assert reader.next(quiz["id"]).status_code == 429


def test_quiz_traces_are_tagged(reader, fake_quiz_ai, spans):
    fake_quiz_ai(FakeQuizProvider([decide("look_ahead"), CHOICE_QUESTION]))

    quiz = reader.start(pages={"start": 1, "end": 9}).json()

    root = next(span for span in spans() if span.name == "quiz-question")
    assert "quiz" in root.attributes["langfuse.trace.tags"]
    assert root.attributes["user.id"] == str(reader.user_id)
    assert root.attributes["session.id"] == quiz["conversation_id"]
    metadata = {
        key.removeprefix("langfuse.observation.metadata."): json.loads(value)
        for key, value in root.attributes.items()
        if key.startswith("langfuse.observation.metadata.")
    }
    assert metadata["quiz_id"] == quiz["id"]
    assert metadata["question_id"] == quiz["questions"][0]["id"]
    assert metadata["scope"] == "pages 1-9"
    assert metadata["kind"] == "multiple_choice"
    assert metadata["decisions"] == ["look_ahead", "ask"]


def test_an_unknown_quiz_is_a_404(reader):
    assert reader.next(str(uuid4())).status_code == 404


def test_the_quiz_belongs_to_its_message(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    message_id = reader.request()

    assert reader.create(message_id).json()["message_id"] == message_id


def test_creating_twice_returns_the_same_quiz(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    message_id = reader.request()

    first = reader.create(message_id).json()

    assert reader.create(message_id).json() == first
    assert len(provider.requests) == 1


def test_creating_from_two_tabs_keeps_one_quiz(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    message_id = reader.request()
    winners = []

    def win_the_race(request):
        provider.on_call = None
        winners.append(reader.create(message_id).json())

    provider.on_call = win_the_race

    assert reader.create(message_id).json() == winners[0]
    assert reader.count(Quiz) == 1


def test_not_enough_info_is_saved_and_not_paid_for_twice(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([decide("give_up")]))
    message_id = reader.request(pages={"start": 1, "end": 3})

    quiz = reader.create(message_id).json()
    calls = len(provider.requests)

    assert quiz["notice"] == NOT_ENOUGH
    assert quiz["questions"] == []
    assert quiz["exhausted_at"] is not None
    assert reader.create(message_id).json() == quiz
    assert len(provider.requests) == calls


def test_a_provider_error_saves_nothing_and_can_be_tried_again(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION], fail_with="Busy."))
    message_id = reader.request()

    assert reader.create(message_id).status_code == 503
    assert reader.count(Quiz) == 0

    provider.fail_with = None
    assert reader.create(message_id).status_code == 200


def test_the_prompt_reaches_every_question(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([SHORT_QUESTION]))
    prompt = "quiz me on pages 4-6, make it hard"

    quiz = reader.start(prompt=prompt).json()
    reader.close_question(quiz["id"])
    reader.next(quiz["id"])

    assert [provider.sent(call)["reader_prompt"] for call in (0, 1)] == [prompt, prompt]


def test_a_range_of_slides_is_used(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    reader.document_id = add_document(
        reader.session, reader.user_id, slide_chunks(9), title="Deck.pptx", file_type="slides"
    )

    quiz = reader.start(pages={"start": 4, "end": 5}).json()

    assert quiz["pages"] == {"start": 4, "end": 5}
    assert [passage["text"].split(".")[0] for passage in provider.sent(0)["passages"]] == ["Slide 4", "Slide 5"]


def test_a_range_past_the_end_makes_no_model_call(reader, fake_quiz_ai):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))

    response = reader.start(pages={"start": 21, "end": 30})

    assert response.status_code == 422
    assert response.json()["detail"] == "The text in this document ends on page 20."
    assert provider.requests == []


def test_two_quizzes_in_one_conversation_can_both_be_answered(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    conversation_id = reader.add_conversation()
    quizzes = [reader.start(conversation_id=conversation_id).json() for _ in range(2)]

    for quiz in quizzes:
        path = f"/quizzes/{quiz['id']}/questions/{quiz['questions'][0]['id']}/answer"
        assert reader.post(path, model="qwen3:4b", answer=None).status_code == 200
        assert len(reader.next(quiz["id"]).json()["questions"]) == 2


def test_creating_a_quiz_shares_the_chat_rate_limit(reader, fake_quiz_ai, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "chat_requests_per_minute", 1)
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    message_id = reader.request()
    reader.create(message_id)

    assert reader.create(message_id).status_code == 429


def test_a_message_without_a_quiz_request_is_a_404(reader, fake_quiz_ai):
    fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    message = Message(
        conversation_id=UUID(reader.add_conversation()), role="assistant", content="Hi", status="completed"
    )
    reader.session.add(message)
    reader.session.commit()

    assert reader.create(str(message.id)).status_code == 404


@pytest.mark.parametrize("route", ["create", "read existing", "next", "list"])
def test_other_users_get_404(reader, fake_quiz_ai, create_user, route):
    provider = fake_quiz_ai(FakeQuizProvider([CHOICE_QUESTION]))
    message_id = reader.request()
    quiz = reader.create(message_id).json()
    _, stranger = create_user()
    calls = len(provider.requests)

    if route == "create":
        response = reader.create(reader.request(), headers=stranger)
    elif route == "read existing":
        response = reader.create(message_id, headers=stranger)
    elif route == "next":
        response = reader.next(quiz["id"], headers=stranger)
    else:
        response = reader.list(quiz["conversation_id"], headers=stranger)

    assert response.status_code == 404
    assert len(provider.requests) == calls
