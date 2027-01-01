import json
from decimal import Decimal

import pytest
from langfuse import Langfuse
from pydantic import SecretStr

from app.core import tracing
from app.features.chat.understand import Understanding
from evals.intent import run as intent
from evals.intent.cases import CASES_FILE, Case, read_cases
from evals.intent.scoring import score_case, summarize
from tests.fakes import FakeChatProvider

QUIZ = {"quiz": True, "answer": False, "pages": [2, 9], "topic": "osmosis"}


def understanding(**changes) -> Understanding:
    fields = {"search_query": "x", "wants_quiz": True, "other_request": None, "start_page": 2, "end_page": 9}
    return Understanding(**{**fields, "topic": "Osmosis in cells", **changes})


def case(expected: dict) -> Case:
    return Case(id="m1", message="Quiz me", expected=expected)


def test_the_cases_are_valid_and_cover_both_sides():
    cases = read_cases(CASES_FILE)

    assert len({item.id for item in cases}) == len(cases) >= 40
    assert {item.expected.quiz for item in cases} == {True, False}


@pytest.mark.parametrize(
    ("changes", "missed"),
    [
        ({}, []),
        ({"other_request": "Explain osmosis"}, ["answer"]),
        ({"end_page": 10}, ["pages"]),
        ({"topic": None}, ["topic"]),
        ({"topic": "meiosis"}, ["topic"]),
        ({"wants_quiz": False}, ["quiz", "answer", "pages", "topic"]),
    ],
)
def test_a_quiz_request_is_scored_on_every_check(changes, missed):
    scores = score_case(case(QUIZ), understanding(**changes))

    assert [check for check, passed in scores.items() if not passed] == missed


def test_an_unasked_topic_is_a_miss():
    expected = {**QUIZ, "topic": None}

    assert score_case(case(expected), understanding())["topic"] is False


def test_an_ordinary_message_is_only_scored_on_the_quiz():
    assert score_case(case({"quiz": False}), understanding()) == {"quiz": False}


def test_the_summary_counts_only_the_checks_that_apply():
    summary = summarize([{"quiz": True}, {"quiz": False, "answer": False, "pages": True, "topic": True}])

    assert summary["quiz"] == {"passed": 1, "total": 2}
    assert summary["pages"] == {"passed": 1, "total": 1}


@pytest.fixture
def run_intent(create_user, monkeypatch, tmp_path, test_settings, scores):
    user_id, _ = create_user()
    provider = FakeChatProvider([understanding().model_dump_json()])
    monkeypatch.setattr(test_settings, "openai_api_key", SecretStr("sk-test"))
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(1))
    monkeypatch.setattr(intent, "RESULTS_DIRECTORY", tmp_path)
    monkeypatch.setattr(intent, "get_chat_provider", lambda model: provider)

    def run(*arguments: str) -> dict:
        intent.main(["gpt-6-luna", *arguments, "--user", str(user_id)])
        [path] = tmp_path.glob("intent_*.json")
        return json.loads(path.read_text(encoding="utf-8"))

    return run, provider


def test_a_run_scores_and_saves_each_message(run_intent, capsys):
    run, provider = run_intent

    saved = run("3")

    assert len(provider.requests) == saved["ran"] == 3
    assert saved["scores"]["quiz"] == {"passed": 3, "total": 3}
    assert saved["spent_usd"] > 0
    assert "Search queries:" in capsys.readouterr().out


def test_a_run_stops_at_its_spending_cap(run_intent, monkeypatch, capsys):
    run, provider = run_intent
    monkeypatch.setattr(intent, "MAX_USD", Decimal("0.0000001"))

    saved = run()

    assert len(provider.requests) == saved["ran"] == 1
    assert "Stopped early" in capsys.readouterr().out


def test_each_message_is_sent_to_langfuse_with_its_checks(run_intent, scores, spans):
    run, _ = run_intent

    saved = run("3")

    assert len([span for span in spans() if span.name == "experiment-item-task"]) == 3
    assert {score["name"] for score in scores} <= {"quiz", "answer", "pages", "topic"}
    assert sum(score["name"] == "quiz" for score in scores) == saved["scores"]["quiz"]["total"]


@pytest.mark.parametrize(
    ("url", "message"),
    [("https://us.cloud.langfuse.com", "points at us.cloud"), ("http://localhost:3100", "wouldn't be traced")],
)
def test_a_run_needs_a_local_langfuse_that_answers(run_intent, test_settings, monkeypatch, url, message):
    run, provider = run_intent
    monkeypatch.setattr(tracing, "should_trace", lambda: True)
    monkeypatch.setattr(test_settings, "langfuse_base_url", url)
    monkeypatch.setattr(Langfuse, "auth_check", lambda client: 1 / 0)

    with pytest.raises(SystemExit, match=message):
        run("3")

    assert provider.requests == []
