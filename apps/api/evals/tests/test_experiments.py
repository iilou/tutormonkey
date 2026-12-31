import json
from types import SimpleNamespace

import pytest
from langfuse import Langfuse
from langfuse.api import DatasetStatus, NotFoundError

from app.core import tracing
from evals.questions.cases import read_questions
from evals.retrieval import run as retrieval
from evals.retrieval.results import STRATEGIES
from evals.shared.experiments import describe_question, open_dataset
from evals.tests.conftest import SCAN
from tests.fakes import FakeChatProvider, FakeJudge

SEARCH_SCORES = ["hit@5", "mrr", "ndcg@5", "precision@5"]


class FakeLangfuse:
    def __init__(self) -> None:
        self.items = None
        self.written: list[str] = []
        self.checks = 0

    def auth_check(self) -> None:
        self.checks += 1

    def flush(self) -> None:
        pass

    def get_dataset(self, name: str):
        if self.items is None:
            raise NotFoundError(body="No such dataset.")
        return SimpleNamespace(items=list(self.items.values()))

    def create_dataset(self, name: str, description: str) -> None:
        self.items = {}

    def create_dataset_item(self, status=DatasetStatus.ACTIVE, **item):
        self.written.append(item["id"])
        self.items[item["id"]] = SimpleNamespace(**item, status=status, dataset_id="dataset")
        return self.items[item["id"]]


def refuse(client):
    raise ConnectionError("Connection refused.")


def tasks(spans) -> list:
    return [span for span in spans() if span.name == "experiment-item-task"]


def experiment_names(spans) -> list[str]:
    return read_metadata(spans, "experiment_run_name")


def read_metadata(spans, name: str) -> list[str]:
    return [json.loads(span.attributes[f"langfuse.observation.metadata.{name}"]) for span in tasks(spans)]


def values(scores: list[dict]) -> dict[str, float]:
    return {score["name"]: score["value"] for score in scores}


def test_each_strategy_is_one_experiment_holding_its_own_steps(run_retrieval, scores, spans):
    run_retrieval("--questions", "cells", "follow-up")

    [path] = run_retrieval.files()
    assert set(experiment_names(spans)) == {f"{path.stem}_{strategy}" for strategy in STRATEGIES}
    assert len(tasks(spans)) == 2 * len(STRATEGIES)
    traces = {span.context.trace_id for span in tasks(spans)}
    searches = [span for span in spans() if span.name == "retrieve"]
    assert {span.context.trace_id for span in searches} == traces
    assert len([span for span in spans() if span.name == "eval-rewrite"]) == 2


def test_retrieval_sends_only_the_four_search_scores(run_retrieval, scores):
    run_retrieval("--questions", "cells", "nothing")

    assert sorted(score["name"] for score in scores) == sorted(SEARCH_SCORES * len(STRATEGIES))
    assert values(scores)["hit@5"] == 1


def test_a_question_on_a_failed_document_scores_zero_with_every_strategy(run_retrieval, scores):
    run_retrieval("--questions", "scan")

    assert len(scores) == len(SEARCH_SCORES) * len(STRATEGIES)
    assert {score["value"] for score in scores} == {0}


def test_generation_sends_its_verdicts_with_the_judges_reason(run_generation, scores, spans):
    run_generation.search("--questions", "cells", "nothing")
    scores.clear()
    run_generation.judge = FakeJudge(verdicts={"answer_correctness": False}, fail={"citation_correctness"})

    run_generation()

    assert sorted((score["name"], score["value"], score["comment"]) for score in scores) == [
        ("answer_correctness", 0, "Checked answer_correctness."),
        ("faithfulness", 1, "Checked faithfulness."),
        ("faithfulness", 1, "Checked faithfulness."),
        ("refusal_correctness", 1, "Checked refusal_correctness."),
    ]
    assert experiment_names(spans).count(run_generation.files()[0].stem) == 2


def test_a_question_that_was_not_searched_is_sent_as_wrong(run_generation, scores):
    run_generation.search("--questions", "scan")
    scores.clear()

    run_generation()

    [score] = scores
    assert (score["name"], score["value"]) == ("answer_correctness", 0)
    assert SCAN in score["comment"]


def test_traces_are_sent_even_when_the_run_stops(run_retrieval, monkeypatch):
    flushes = []
    monkeypatch.setattr(Langfuse, "flush", lambda client: flushes.append(1))
    run_retrieval.rewriter = FakeChatProvider([], fail_with="Down.")

    with pytest.raises(SystemExit, match="failed 3 times"):
        run_retrieval("--questions", "cells")

    assert flushes


@pytest.fixture
def rows(run_retrieval) -> list[dict]:
    return [describe_question(question) for question in read_questions(retrieval.QUESTIONS_FILE)]


def test_the_questions_are_uploaded_once_and_then_only_when_they_change(rows, local_langfuse):
    langfuse = FakeLangfuse()
    file = retrieval.QUESTIONS_FILE

    assert set(open_dataset(langfuse, file, rows)) == {row["id"] for row in rows}
    assert len(langfuse.written) == len(rows)

    langfuse.written.clear()
    open_dataset(langfuse, file, rows)
    assert langfuse.written == []

    changed = [{**rows[0], "expected_output": {"reference_answer": "New."}}, *rows[2:]]
    open_dataset(langfuse, file, changed)
    assert langfuse.written == [f"{file.stem}-{rows[0]['id']}", f"{file.stem}-{rows[1]['id']}"]
    assert langfuse.items[f"{file.stem}-{rows[1]['id']}"].status == DatasetStatus.ARCHIVED


def test_nothing_is_uploaded_with_tracing_off(rows):
    items = open_dataset(None, retrieval.QUESTIONS_FILE, rows)

    assert items["cells"]["input"]["question"] == "What does fermentation make?"


def test_a_traced_run_links_each_question_to_the_dataset(run_retrieval, local_langfuse, monkeypatch, spans):
    fake = FakeLangfuse()
    monkeypatch.setattr(tracing, "start_tracing", lambda: fake)

    run_retrieval("--questions", "cells")

    assert fake.checks == 1
    assert len(fake.written) == 5
    assert set(read_metadata(spans, "dataset_item_id")) == {f"{retrieval.QUESTIONS_FILE.stem}-cells"}


def test_retrieval_stops_before_any_call_when_langfuse_does_not_answer(run_retrieval, local_langfuse, monkeypatch):
    monkeypatch.setattr(Langfuse, "auth_check", refuse)

    with pytest.raises(SystemExit, match="wouldn't be traced"):
        run_retrieval("--questions", "cells")

    assert run_retrieval.files() == run_retrieval.rewriter.requests == []


def test_generation_stops_before_any_call_when_langfuse_does_not_answer(run_generation, test_settings, monkeypatch):
    run_generation.search("--questions", "cells")
    monkeypatch.setattr(tracing, "should_trace", lambda: True)
    monkeypatch.setattr(test_settings, "langfuse_base_url", "http://localhost:3100")
    monkeypatch.setattr(Langfuse, "auth_check", refuse)

    with pytest.raises(SystemExit, match="wouldn't be traced"):
        run_generation()

    assert run_generation.files() == run_generation.provider.requests == []


def test_a_run_never_traces_to_the_hosted_langfuse(run_retrieval, local_langfuse, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "langfuse_base_url", "https://us.cloud.langfuse.com")

    with pytest.raises(SystemExit, match="LANGFUSE_BASE_URL points at us.cloud.langfuse.com"):
        run_retrieval("--questions", "cells")

    assert run_retrieval.files() == []


def test_a_run_with_tracing_off_does_not_need_langfuse(run_retrieval, monkeypatch):
    monkeypatch.setattr(Langfuse, "auth_check", refuse)

    run_retrieval("--questions", "cells")

    assert "cells" in run_retrieval.latest().results
