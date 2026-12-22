from decimal import Decimal
from random import Random

import pytest
from fastapi import HTTPException
from pydantic import SecretStr
from sqlalchemy import func, select, update

from app.core.ai.chat.base import BUSY_MESSAGE
from app.core.ai.chat.models import CHAT_MODELS
from app.core.models import AiUsage, Document, Profile
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.passages import PageRange
from app.features.quizzes.prompt import EarlierQuestion
from app.features.quizzes.scope import resolve_pages
from app.features.quizzes.writing import WritingTask, write_question
from tests.fakes import FakeQuizProvider
from tests.quizzes import CHOICE_QUESTION, SHORT_QUESTION, add_document, book_chunks, decide

LOCAL = next(model for model in CHAT_MODELS if model.id == "qwen3:4b")
HAIKU = next(model for model in CHAT_MODELS if model.id == "claude-haiku-5-5")
SCOPE_MESSAGE = "I can quiz the whole document or a page range, like pages 400–520."


@pytest.fixture
def writer(session, create_user):
    user_id, _ = create_user()

    class Writer:
        def __init__(self) -> None:
            self.user_id = user_id
            self.document_id = add_document(session, user_id, book_chunks(20, chunks_per_page=1))

        def write(self, provider, model=LOCAL, **task):
            fields = {"pages": None, "prompt": None, "used": frozenset(), "earlier": [], **task}
            ai = QuizAi(provider_for=lambda chosen: provider, random=Random(0))
            writing_task = WritingTask(document_id=self.document_id, **fields)
            return write_question(session, ai, user_id, model, writing_task)

        def resolve(self, provider, prompt):
            ai = QuizAi(provider_for=lambda chosen: provider, random=Random(0))
            document = session.get(Document, self.document_id)
            return resolve_pages(session, ai, user_id, LOCAL, document, prompt)

    return Writer()


def pages_sent(provider: FakeQuizProvider, call: int) -> list[int]:
    return [int(passage["text"].split()[1]) for passage in provider.sent(call)["passages"]]


def count_usage(session) -> int:
    return session.scalar(select(func.count()).select_from(AiUsage))


def test_a_question_is_written_from_the_picked_passages(writer):
    provider = FakeQuizProvider([SHORT_QUESTION])

    result = writer.write(provider, pages=PageRange(5, 7))

    assert result.draft.question == SHORT_QUESTION["question"]
    assert [passage.location["page"] for passage in result.passages] == [5, 6, 7]
    assert pages_sent(provider, 0) == [5, 6, 7]
    assert [passage["source_id"] for passage in provider.sent(0)["passages"]] == ["S1", "S2", "S3"]
    assert result.used == {4, 5, 6}
    assert result.prompt_version == "quiz-write-v1"
    assert result.decisions == ["ask"]


def test_the_request_asks_for_structured_output_without_thinking(writer):
    provider = FakeQuizProvider([SHORT_QUESTION])

    writer.write(provider)

    request = provider.requests[0]
    assert request.output_schema["additionalProperties"] is False
    assert not request.model.thinking
    assert request.model.max_output_tokens == 1_024


def test_the_reader_prompt_and_earlier_questions_reach_the_writer(writer):
    provider = FakeQuizProvider([CHOICE_QUESTION])
    earlier = [EarlierQuestion(kind="short_answer", question="What is a node?")]

    writer.write(provider, prompt="quiz me with multiple choice", earlier=earlier)

    sent = provider.sent(0)
    assert sent["reader_prompt"] == "quiz me with multiple choice"
    assert sent["earlier_questions"] == [{"kind": "short_answer", "question": "What is a node?"}]


def test_looking_ahead_adds_the_next_text(writer):
    provider = FakeQuizProvider([decide("look_ahead"), SHORT_QUESTION])

    result = writer.write(provider)

    first, second = pages_sent(provider, 0), pages_sent(provider, 1)
    assert second == [*first, first[-1] + 1]
    assert result.used == {page - 1 for page in second}
    assert result.decisions == ["look_ahead", "ask"]


def test_looking_back_adds_the_text_before(writer):
    provider = FakeQuizProvider([decide("look_back"), SHORT_QUESTION])

    writer.write(provider)

    first, second = pages_sent(provider, 0), pages_sent(provider, 1)
    assert second == [first[0] - 1, *first]


def test_only_possible_directions_are_offered(writer):
    provider = FakeQuizProvider([SHORT_QUESTION])

    writer.write(provider, used=frozenset(range(4, 20)))

    expected = {1: ["look_ahead"], 2: ["look_back"]}
    assert provider.sent(0)["can_look"] == expected[pages_sent(provider, 0)[0]]


def test_no_direction_is_offered_after_two_looks(writer):
    provider = FakeQuizProvider([decide("look_back"), decide("look_ahead"), SHORT_QUESTION])

    writer.write(provider)

    assert provider.sent(0)["can_look"] == ["look_back", "look_ahead"]
    assert provider.sent(2)["can_look"] == []


def test_looking_is_not_offered_past_the_page_range(writer):
    provider = FakeQuizProvider([SHORT_QUESTION])

    writer.write(provider, pages=PageRange(5, 7))

    assert provider.sent(0)["can_look"] == []


def test_a_direction_that_was_not_offered_counts_as_giving_up(writer):
    provider = FakeQuizProvider([decide("look_ahead"), SHORT_QUESTION])

    result = writer.write(provider, pages=PageRange(5, 7))

    assert result.draft is None
    assert len(provider.requests) == 1


def test_giving_up_moves_to_unused_text(writer):
    provider = FakeQuizProvider([decide("give_up"), SHORT_QUESTION])

    result = writer.write(provider)

    first, second = set(pages_sent(provider, 0)), set(pages_sent(provider, 1))
    assert not first & second
    assert result.used == {page - 1 for page in first | second}


def test_writing_stops_after_six_calls(writer):
    provider = FakeQuizProvider([decide("give_up")])

    result = writer.write(provider)

    assert result.draft is None
    assert len(provider.requests) == 6


def test_writing_stops_when_the_text_runs_out(writer):
    provider = FakeQuizProvider([decide("give_up")])

    result = writer.write(provider, pages=PageRange(1, 3))

    assert result.draft is None
    assert len(provider.requests) == 1


def test_a_document_without_text_makes_no_call(session, writer):
    writer.document_id = add_document(session, writer.user_id, [])
    provider = FakeQuizProvider([SHORT_QUESTION])

    assert writer.write(provider).draft is None
    assert provider.requests == []


@pytest.mark.parametrize(
    "reply",
    ["I can't help with that.", '{"decision": "ask"', {**SHORT_QUESTION, "key_points": []}],
)
def test_unusable_replies_are_charged_and_tried_again(session, writer, reply):
    provider = FakeQuizProvider([reply, SHORT_QUESTION])

    result = writer.write(provider)

    assert result.draft is not None
    assert pages_sent(provider, 0) == pages_sent(provider, 1)
    assert count_usage(session) == 2
    assert result.decisions == ["invalid", "ask"]


def test_two_unusable_replies_in_a_row_move_to_other_text(writer):
    provider = FakeQuizProvider(["I can't help with that.", "Still no.", SHORT_QUESTION])

    result = writer.write(provider)

    first, second, third = (set(pages_sent(provider, call)) for call in range(3))
    assert first == second
    assert not first & third
    assert result.draft is not None
    assert result.used == {page - 1 for page in first | third}


def test_unusable_replies_keep_trying_the_only_text_there_is(writer):
    provider = FakeQuizProvider(["No.", "No.", "No.", SHORT_QUESTION])

    result = writer.write(provider, pages=PageRange(5, 7))

    assert result.draft is not None
    assert pages_sent(provider, 3) == [5, 6, 7]


def test_a_cut_off_reply_is_not_used(writer):
    provider = FakeQuizProvider([SHORT_QUESTION], cut_off_first=1)

    writer.write(provider)

    assert len(provider.requests) == 2


def test_credit_is_checked_before_every_call(session, writer, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "anthropic_api_key", SecretStr("key"))
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(1))
    session.execute(update(Profile).where(Profile.user_id == writer.user_id).values(llm_credit=0))
    session.commit()
    provider = FakeQuizProvider([decide("give_up")])

    with pytest.raises(HTTPException) as refused:
        writer.write(provider, model=HAIKU)

    assert refused.value.status_code == 429
    assert len(provider.requests) == 1


def test_no_connection_is_held_during_a_call(session, writer):
    held = []
    provider = FakeQuizProvider(
        [decide("give_up"), SHORT_QUESTION],
        on_call=lambda request: held.append(session.in_transaction()),
    )

    writer.write(provider)

    assert held == [False, False]


def test_a_provider_error_is_a_503(session, writer):
    provider = FakeQuizProvider([], fail_with=BUSY_MESSAGE)

    with pytest.raises(HTTPException) as failed:
        writer.write(provider)

    assert failed.value.status_code == 503
    assert failed.value.detail == BUSY_MESSAGE


def test_a_bare_request_needs_no_model_call(writer):
    provider = FakeQuizProvider([])

    assert writer.resolve(provider, "quiz me") is None
    assert provider.requests == []


@pytest.mark.parametrize(
    ("reply", "expected"),
    [
        ({"kind": "whole_document", "start_page": None, "end_page": None}, None),
        ({"kind": "page_range", "start_page": 12, "end_page": 12}, PageRange(12, 12)),
        ({"kind": "PAGE_RANGE", "start_page": 15, "end_page": 90}, PageRange(15, 20)),
    ],
)
def test_the_prompt_sets_the_scope(writer, reply, expected):
    provider = FakeQuizProvider([reply])

    assert writer.resolve(provider, "quiz me on something") == expected
    assert provider.requests[0].prompt_version == "quiz-scope-v1"
    assert provider.requests[0].model.max_output_tokens == 100


@pytest.mark.parametrize(
    "reply",
    [
        {"kind": "unsupported", "start_page": None, "end_page": None},
        {"kind": "page_range", "start_page": 4, "end_page": None},
        "Sorry, no.",
    ],
)
def test_other_scopes_are_refused(writer, reply):
    with pytest.raises(HTTPException) as refused:
        writer.resolve(FakeQuizProvider([reply]), "quiz me on photosynthesis")

    assert refused.value.status_code == 422
    assert refused.value.detail == SCOPE_MESSAGE
