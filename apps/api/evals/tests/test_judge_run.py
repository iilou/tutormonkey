import json
from decimal import Decimal

import pytest

from evals.generation import judging
from evals.judge import run as judge_run
from evals.tests.conftest import HAIKU, LUNA
from tests.fakes import FakeJudge


@pytest.fixture
def saved_answers(generation_run, monkeypatch):
    judges = {"current": FakeJudge()}
    monkeypatch.setattr(judging, "get_judge", lambda: judges["current"])

    def generate(*extra: str):
        generation_run["run"]("--allow-free-models", "--no-judge", *extra)
        [path] = generation_run["results"].glob("generation_*_answers.jsonl")
        return path

    def rejudge(answers_path, *extra: str) -> None:
        judge_run.main(
            [
                "--answers",
                str(answers_path),
                "--results",
                str(generation_run["results"]),
                *extra,
            ]
        )

    def use_judge(judge: FakeJudge) -> None:
        judges["current"] = judge

    return {
        "generate": generate,
        "rejudge": rejudge,
        "use_judge": use_judge,
        "judges": judges,
        "results": generation_run["results"],
        "providers": generation_run["providers"],
        "scores": generation_run["scores"],
    }


def read_judge_latest(saved_answers) -> dict:
    return json.loads((saved_answers["results"] / "judge_latest.json").read_text(encoding="utf-8"))


def read_verdicts(saved_answers) -> list[dict]:
    [path] = saved_answers["results"].glob("judge_*_verdicts.jsonl")
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def test_saved_answers_are_judged_without_calling_a_generator(saved_answers, capsys):
    answers_path = saved_answers["generate"]()
    chats_before = len(saved_answers["providers"][LUNA].requests)

    saved_answers["rejudge"](answers_path)

    assert len(saved_answers["providers"][LUNA].requests) == chats_before
    latest = read_judge_latest(saved_answers)
    assert latest["generators"][LUNA]["faithfulness"]["mean"] == 1.0
    assert latest["paired"]["first"] == LUNA
    assert latest["judge_model"] == "fake-judge"
    assert latest["judge_spent_usd"] == pytest.approx(0.002)
    assert latest["golden_file"] == "golden_test.jsonl"
    assert latest["split"] == "dev"
    verdicts = read_verdicts(saved_answers)
    assert len(verdicts) == 20
    assert {line["generator"] for line in verdicts} == {LUNA, HAIKU}
    first = saved_answers["judges"]["current"].requests[0]
    assert first.passages[0]["source_id"] == "S1"
    assert "| gpt-6-luna |" in capsys.readouterr().out


def test_criteria_limits_what_is_judged(saved_answers):
    answers_path = saved_answers["generate"]()

    saved_answers["rejudge"](answers_path, "--criteria", "answer_correctness")

    criteria = {request.criterion for request in saved_answers["judges"]["current"].requests}
    assert criteria == {"answer_correctness"}


def test_an_answers_file_without_passages_is_refused(saved_answers):
    answers_path = saved_answers["generate"]()
    lines = [json.loads(line) for line in answers_path.read_text(encoding="utf-8").splitlines()]
    del lines[0]["passages"]
    answers_path.write_text("".join(json.dumps(line) + "\n" for line in lines), encoding="utf-8")

    with pytest.raises(SystemExit, match="no passages"):
        saved_answers["rejudge"](answers_path)

    assert saved_answers["judges"]["current"].requests == []


def test_a_missing_judge_key_is_refused(saved_answers, test_settings, monkeypatch):
    answers_path = saved_answers["generate"]()
    monkeypatch.setattr(test_settings, "openrouter_api_key", None)

    with pytest.raises(SystemExit, match="OPENROUTER_API_KEY"):
        saved_answers["rejudge"](answers_path)


def test_the_spend_cap_stops_judging(saved_answers):
    answers_path = saved_answers["generate"]()
    saved_answers["use_judge"](FakeJudge(cost=Decimal("1")))

    with pytest.raises(SystemExit, match="--max-usd"):
        saved_answers["rejudge"](answers_path, "--max-usd", "1.5")

    assert len(saved_answers["judges"]["current"].requests) == 2
    assert not list(saved_answers["results"].glob("judge_*"))


def test_rejudging_replaces_scores_on_the_answer_trace(saved_answers, hosted_dataset, spans):
    answers_path = saved_answers["generate"]("--trace")
    trace_ids = {
        line["generators"][LUNA]["trace_id"] for line in map(json.loads, answers_path.read_text().splitlines())
    }
    scores = saved_answers["scores"]
    scores.clear()

    saved_answers["rejudge"](answers_path, "--trace")
    first_ids = sorted(score["score_id"] for score in scores)
    scores.clear()
    saved_answers["rejudge"](answers_path, "--trace")
    second_ids = sorted(score["score_id"] for score in scores)

    assert first_ids == second_ids
    assert len(first_ids) == 20
    for score in scores:
        assert score["score_id"] == f"{score['trace_id']}-{score['name']}"
        assert score["data_type"] == "BOOLEAN"
        assert score["comment"].startswith("Checked")
    assert trace_ids <= {score["trace_id"] for score in scores}
    judged = [span for span in spans() if span.name == "judge-faithfulness"]
    assert {format(span.context.trace_id, "032x") for span in judged} >= trace_ids


def test_the_first_rejudge_replaces_the_inline_verdict_scores(saved_answers, generation_run, hosted_dataset, spans):
    generation_run["run"]("--allow-free-models", "--trace")
    [answers_path] = saved_answers["results"].glob("generation_*_answers.jsonl")
    criteria = {"refusal_correctness", "faithfulness", "citation_correctness", "answer_correctness"}
    scores = saved_answers["scores"]
    inline_ids = sorted(score.get("score_id") for score in scores if score["name"] in criteria)
    scores.clear()

    saved_answers["rejudge"](answers_path, "--trace")

    rejudged_ids = sorted(score["score_id"] for score in scores)
    assert len(inline_ids) == 20
    assert inline_ids == rejudged_ids
