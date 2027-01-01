import json
from decimal import Decimal

import pytest

from evals.generation import run
from evals.shared import asking
from evals.tests.conftest import CELLS, DECK, QWEN, SCAN, read_rows, sent
from tests.fakes import FakeChatProvider, FakeJudge, understands


class DownAfter(FakeChatProvider):
    def __init__(self, reply_parts: list[str], answered: int) -> None:
        super().__init__(reply_parts)
        self.answered = answered

    def stream(self, request):
        if len(self.requests) >= self.answered:
            self.fail_with = "Down."
        return super().stream(request)


def test_questions_with_a_gap_are_counted_apart_and_left_out_of_answer_correctness(run_generation, capsys):
    run_generation.judge = FakeJudge(verdicts={"gap_disclosure": False})

    run_generation()

    rows = read_rows(capsys.readouterr().out.split("on the passages of")[1])
    assert rows["Gap disclosure, not covered"] == ["0/1 (0%)"]
    assert rows["Gap disclosure, partly covered"] == ["0/1 (0%)"]
    assert rows["Faithfulness"] == ["5/5 (100%)"]
    assert rows["Citation correctness"] == ["5/5 (100%)"]
    assert rows["Answer correctness"] == ["3/4 (75%)"]
    assert rows["All"] == ["3/4 (75%)", "3/3 (100%)", "3/3 (100%)"]


def test_the_model_gets_the_saved_passages_and_nothing_is_searched_again(run_generation):
    run_generation.search("--questions", "follow-up")
    searches = len(run_generation.search.embedder.queries)

    run_generation()

    assert len(run_generation.search.embedder.queries) == searches
    assert len(run_generation.search.rewriter.requests) == 1
    [request] = run_generation.provider.requests
    assert [message.content for message in request.messages[:-1]] == ["Name two sugars", "Sucrose and lactose."]
    evidence = sent(run_generation.provider, 0)["library_evidence"]
    assert {item["document"] for item in evidence} == {CELLS, DECK}
    saved = run_generation.search.latest().results["follow-up"].searches["hybrid_rerank"].passages
    assert [item["text"] for item in evidence] == [passage.text for passage in saved]
    assert run_generation.latest().info.retrieval_file == run_generation.search.files()[0].name


def test_time_cost_and_tokens_are_saved_and_reported_without_the_judge(run_generation, capsys):
    run_generation(searched=("cells",))

    answer = run_generation.latest().results["cells"]
    assert 0 <= answer.first_token_seconds <= answer.seconds
    assert (answer.usage.input_tokens, answer.usage.output_tokens) == (100, 20)
    assert answer.usage.cost_usd == (100 * Decimal("0.10") + 20 * Decimal("0.50")) / 1_000_000
    assert answer.cost_usd == answer.usage.cost_usd + Decimal("0.0003")
    rows = read_rows(capsys.readouterr().out)
    assert rows["Cost per 1,000 answers"] == ["$0.02"]
    assert rows["Tokens in / out, mean"] == ["100 / 20"]


def test_a_question_that_was_not_searched_is_wrong_without_a_model_call(run_generation, capsys):
    run_generation(searched=("scan",))

    assert run_generation.provider.requests == run_generation.judge.requests == []
    assert run_generation.latest().results["scan"].passed("answer_correctness") is False
    assert f"scan: {SCAN} isn't indexed" in capsys.readouterr().out


def test_only_the_rest_of_a_quiz_request_is_answered(run_generation):
    run_generation.search.rewriter = understands("x", wants_quiz=True, other_request="Explain lactate")

    run_generation(searched=("cells",))

    assert sent(run_generation.provider, 0)["question"] == "Explain lactate"
    assert "Do not write quiz questions" in run_generation.provider.requests[0].instructions


def test_a_judge_error_is_left_out_of_the_scores_and_listed(run_generation, capsys):
    run_generation.judge = FakeJudge(fail={"faithfulness"})

    run_generation(searched=("cells",))

    output = capsys.readouterr().out
    assert read_rows(output)["Faithfulness"] == ["–"]
    assert "- cells, faithfulness: Judge is down." in output


def test_a_local_model_needs_no_keys(run_generation, test_settings, monkeypatch):
    run_generation.search("--questions", "cells")
    for name in ("openai_api_key", "voyage_api_key", "openrouter_api_key"):
        monkeypatch.setattr(test_settings, name, None)

    run_generation(model=QWEN)

    assert run_generation.latest().results["cells"].passed("answer_correctness") is True


def test_a_missing_judge_key_stops_a_paid_run_before_any_call(run_generation, test_settings, monkeypatch):
    run_generation.search("--questions", "cells")
    monkeypatch.setattr(test_settings, "openrouter_api_key", None)

    with pytest.raises(SystemExit, match="OPENROUTER_API_KEY"):
        run_generation()

    assert run_generation.files() == []


def test_a_run_stops_at_the_cap(run_generation, monkeypatch, capsys):
    monkeypatch.setattr(asking, "MAX_USD", Decimal("1.5"))
    run_generation.judge = FakeJudge(cost=Decimal("1"))

    run_generation(searched=("cells", "follow-up", "nothing"))

    assert list(run_generation.latest().results) == ["cells"]
    assert "Stopped at the $1.5 cap with 2 questions left." in capsys.readouterr().out


def test_a_short_outage_does_not_stop_the_run(run_generation):
    run_generation.provider = FakeChatProvider(["Fine [[S1]]."], fail_with="Busy.", fail_first=2)

    run_generation(searched=("cells",))

    assert run_generation.latest().results["cells"].answer == "Fine [[S1]]."


def test_a_stopped_run_can_be_finished(run_generation):
    run_generation.provider = DownAfter(["First [[S1]]."], answered=1)
    with pytest.raises(SystemExit, match="--resume"):
        run_generation(searched=("cells", "follow-up"))
    [path] = run_generation.files()

    run_generation.provider = FakeChatProvider(["Second."])
    run_generation("--resume", str(path))

    assert run_generation.files() == [path]
    answers = {answer.id: answer.answer for answer in run_generation.latest().results.values()}
    assert answers == {"cells": "First [[S1]].", "follow-up": "Second."}


def test_a_run_is_only_resumed_with_the_same_prompt(run_generation, monkeypatch):
    run_generation(searched=("cells",))
    monkeypatch.setattr(run, "CHAT_PROMPT_VERSION", "chat-v99")

    with pytest.raises(SystemExit, match="Resume it with the same ones"):
        run_generation("--resume", str(run_generation.files()[0]))


def test_a_comparison_lists_the_answers_that_changed(run_generation, monkeypatch, capsys):
    run_generation.judge = FakeJudge(verdicts={"gap_disclosure": False})
    run_generation(searched=("cells", "nothing"))
    [earlier] = run_generation.files()
    capsys.readouterr()

    run_generation.judge = FakeJudge(verdicts={"answer_correctness": False})
    monkeypatch.setattr(run, "RESULTS_DIRECTORY", run_generation.directory / "later")
    run_generation("--compare", str(earlier))

    compared = capsys.readouterr().out.split("Compared with")[1]
    assert read_rows(compared)["Answer correctness"] == ["1/1 (100%) → 0/1 (0%)"]
    assert "Answer correctness, right to wrong (1):\n- cells: What does fermentation make?" in compared
    assert "Gap disclosure, wrong to right (1):\n- nothing: Who discovered water?" in compared


def test_a_run_from_before_gap_disclosure_opens_and_warns_that_the_rules_changed(run_generation, capsys):
    run_generation(searched=("cells", "nothing"))
    [path] = run_generation.files()
    info, *answers = (json.loads(line) for line in path.read_text(encoding="utf-8").splitlines())
    del info["judge_prompts"]
    for answer in answers:
        if "gap_disclosure" in answer["verdicts"]:
            answer["verdicts"]["refusal_correctness"] = answer["verdicts"].pop("gap_disclosure")
    old = path.with_name("old.json")
    old.write_text("\n".join(json.dumps(line) for line in (info, *answers)), encoding="utf-8")
    capsys.readouterr()

    run_generation("--compare", str(old))

    compared = capsys.readouterr().out.split("Compared with")[1]
    assert read_rows(compared)["Gap disclosure, not covered"] == ["– → 1/1 (100%)"]
    assert "the judge's rules changed:\n- Gap disclosure\n- Faithfulness\n\n" in compared


def test_a_generation_file_is_not_accepted_as_searches(run_generation):
    run_generation(searched=("cells",))

    with pytest.raises(SystemExit, match="isn't a results file from evals.retrieval"):
        run.main([QWEN, str(run_generation.files()[0])])
