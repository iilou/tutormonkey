import json

import pytest
from langfuse import Langfuse
from pydantic import SecretStr

from evals.tests.conftest import SCAN
from tests.fakes import FakeChatProvider, FakeJudge


@pytest.fixture
def scores(run_eval, monkeypatch) -> list[dict]:
    sent = []
    monkeypatch.setattr(Langfuse, "score_current_trace", lambda client, **score: sent.append(score))
    return sent


@pytest.fixture
def local_langfuse(test_settings, monkeypatch) -> None:
    monkeypatch.setattr(test_settings, "tracing_enabled", True)
    monkeypatch.setattr(test_settings, "langfuse_public_key", "pk-lf-test")
    monkeypatch.setattr(test_settings, "langfuse_secret_key", SecretStr("sk-lf-test"))
    monkeypatch.setattr(test_settings, "langfuse_base_url", "http://localhost:3100")


def refuse(client):
    raise ConnectionError("Connection refused.")


def roots(spans) -> list:
    return [span for span in spans() if span.name == "eval-question"]


def values(scores: list[dict]) -> dict[str, int]:
    return {score["name"]: score["value"] for score in scores}


def test_each_question_is_one_trace_holding_every_step(run_eval, scores, spans):
    run_eval("--questions", "cells", "nothing")

    first, second = roots(spans)
    assert first.context.trace_id != second.context.trace_id
    steps = {span.name for span in spans() if span.context.trace_id == first.context.trace_id}
    assert {"understand", "retrieve", "chat", "judge-answer_correctness", "judge-faithfulness"} <= steps
    [path] = run_eval.files()
    assert first.attributes["session.id"] == second.attributes["session.id"] == path.stem
    assert "Lactate" in first.attributes["langfuse.observation.output"]
    assert json.loads(first.attributes["langfuse.observation.metadata.facts"])[0][0]["page"] == 2


def test_the_scores_are_on_the_trace_with_the_judges_reason(run_eval, scores):
    run_eval.judge = FakeJudge(verdicts={"answer_correctness": False})

    run_eval("--questions", "cells")

    sent = values(scores)
    assert (sent["hit@5"], sent["correct"], sent["faithfulness"], sent["citation_correctness"]) == (1, 0, 1, 1)
    assert {"mrr", "precision@5", "ndcg@5"} <= set(sent)
    [correct] = [score for score in scores if score["name"] == "correct"]
    assert correct["comment"] == "Checked answer_correctness."


def test_a_no_answer_question_is_correct_when_it_refuses_and_has_no_search_scores(run_eval, scores):
    run_eval("--questions", "nothing")

    assert values(scores) == {"correct": 1, "faithfulness": 1}


def test_a_question_on_a_failed_document_scores_zero_with_the_reason(run_eval, scores, spans):
    run_eval("--questions", "scan")

    assert values(scores) == {"hit@5": 0, "mrr": 0, "precision@5": 0, "ndcg@5": 0, "correct": 0}
    assert SCAN in scores[-1]["comment"]
    assert len(roots(spans)) == 1


def test_a_judge_error_sends_no_score(run_eval, scores):
    run_eval.judge = FakeJudge(fail={"answer_correctness"})

    run_eval("--questions", "cells")

    assert "correct" not in values(scores)


def test_traces_are_sent_even_when_the_run_stops(run_eval, scores, monkeypatch):
    flushes = []
    monkeypatch.setattr(Langfuse, "flush", lambda client: flushes.append(1))
    run_eval.provider = FakeChatProvider([], fail_with="Down.")

    with pytest.raises(SystemExit):
        run_eval("--questions", "cells")

    assert flushes == [1]
    assert scores == []


def test_a_retrieval_only_run_sends_search_scores_only(run_eval, scores):
    run_eval("--questions", "cells", "nothing", "--retrieval-only")

    assert [score["name"] for score in scores] == ["hit@5", "mrr", "precision@5", "ndcg@5"]


def test_a_traced_run_goes_ahead_when_langfuse_answers(run_eval, local_langfuse, monkeypatch):
    checks = []
    monkeypatch.setattr(Langfuse, "auth_check", lambda client: checks.append(1))

    run_eval("--questions", "cells")

    assert checks == [1]
    assert "cells" in run_eval.latest().results


def test_a_run_stops_before_any_call_when_langfuse_does_not_answer(run_eval, local_langfuse, monkeypatch):
    monkeypatch.setattr(Langfuse, "auth_check", refuse)

    with pytest.raises(SystemExit, match="wouldn't be traced"):
        run_eval("--questions", "cells")

    assert run_eval.files() == []
    assert run_eval.provider.requests == []


def test_a_run_never_traces_to_the_hosted_langfuse(run_eval, local_langfuse, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "langfuse_base_url", "https://us.cloud.langfuse.com")

    with pytest.raises(SystemExit, match="LANGFUSE_BASE_URL points at us.cloud.langfuse.com"):
        run_eval("--questions", "cells")

    assert run_eval.files() == []


def test_a_run_with_tracing_off_does_not_need_langfuse(run_eval, local_langfuse, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "tracing_enabled", False)
    monkeypatch.setattr(Langfuse, "auth_check", refuse)

    run_eval("--questions", "cells")

    assert "cells" in run_eval.latest().results
