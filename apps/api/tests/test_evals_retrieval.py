import json
import logging
from decimal import Decimal

import pytest
from langfuse import Langfuse
from langfuse._client.resource_manager import LangfuseResourceManager
from pydantic import SecretStr

from app.core.models import Chunk
from app.features.chat import rerank, search
from evals import dataset, retrieval
from evals.gate import BASELINE_FILE, LATEST_FILE, check_gate
from tests.fakes import FakeEmbedder, FakeLangfuseDatasets, FakeReranker, vector_pointing_at

ORCHID = "Zygomorphic orchid flowers are bilaterally symmetric."
CELL = "The mitochondria is the powerhouse of the cell."


@pytest.fixture
def eval_run(session, create_user, upload_document, tmp_path, monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "tracing_enabled", False)
    scores = []
    monkeypatch.setattr(Langfuse, "create_score", lambda client, **score: scores.append(score))
    monkeypatch.setattr(Langfuse, "_get_project_id", lambda client: "project-test")
    monkeypatch.setattr(test_settings, "rerank_daily_limit_usd", Decimal(1))
    user_id, headers = create_user()
    document = upload_document(headers, title="biology.txt", content=b"Biology.")
    for index, (text, position) in enumerate([(ORCHID, 5), (CELL, 3), ("Unrelated filler text.", 7)]):
        session.add(
            Chunk(
                document_id=document["id"],
                chunk_index=index,
                text=text,
                embedding=vector_pointing_at(position),
                embedding_model=FakeEmbedder.model_name,
                location={"kind": "text", "start": 0, "end": len(text)},
            )
        )
    session.commit()

    golden = tmp_path / "golden_test.jsonl"
    rows = [
        golden_row("q001", "zygomorphic", ORCHID, tags=["exact-term"], source="human"),
        golden_row("q002", "powerhouse cell", CELL, tags=["paraphrase"], source="claude"),
        {**golden_row("q003", "who found orchids?", None, tags=["unanswerable"]), "answerable": False},
        {**golden_row("q004", "mitochondria", CELL), "split": "test"},
    ]
    golden.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")

    def use(reranker: FakeReranker | None = None) -> None:
        chosen_reranker = reranker or FakeReranker(usd_per_million_tokens=1)
        embedder = FakeEmbedder(query_position=3)
        monkeypatch.setattr(search, "get_embedder", lambda: embedder)
        monkeypatch.setattr(rerank, "get_reranker", lambda: chosen_reranker)
        monkeypatch.setattr(retrieval, "get_embedder", lambda: embedder)
        monkeypatch.setattr(retrieval, "get_reranker", lambda: chosen_reranker)

    def run(*extra: str) -> None:
        retrieval.main(
            [
                "--user",
                str(user_id),
                "--golden",
                str(golden),
                "--results",
                str(tmp_path / "results"),
                "--strategies",
                "bm25",
                "hybrid_rerank",
                *extra,
            ]
        )

    use()
    return {"run": run, "use": use, "results": tmp_path / "results", "user_id": user_id, "scores": scores}


@pytest.fixture
def hosted_dataset(monkeypatch, test_settings) -> FakeLangfuseDatasets:
    monkeypatch.setattr(test_settings, "langfuse_public_key", "pk-lf-test")
    monkeypatch.setattr(test_settings, "langfuse_secret_key", SecretStr("sk-lf-test"))
    langfuse = FakeLangfuseDatasets(exists=False)
    real_sync = dataset.sync_dataset

    def sync_to_fake(client, golden_file: str, rows: list[dict]):
        return real_sync(langfuse, golden_file, rows)

    monkeypatch.setattr(dataset, "sync_dataset", sync_to_fake)
    return langfuse


@pytest.fixture
def spans(langfuse_client, span_exporter):
    langfuse_client.flush()
    span_exporter.clear()

    def finished() -> list:
        langfuse_client.flush()
        return list(span_exporter.get_finished_spans())

    return finished


def golden_row(question_id: str, question: str, evidence: str | None, tags=None, source="human") -> dict:
    spans = []
    if evidence:
        spans = [{"document": "biology.txt", "page": None, "quote": evidence, "text": evidence.lower(), "grade": 2}]
    return {
        "id": question_id,
        "question": question,
        "answerable": True,
        "reference_answer": "",
        "tags": tags or ["explanation"],
        "split": "dev",
        "source": source,
        "spans": spans,
    }


def read_result(eval_run, name: str) -> dict:
    return json.loads((eval_run["results"] / name).read_text(encoding="utf-8"))


def test_a_run_scores_the_dev_split_and_writes_results(eval_run, capsys):
    eval_run["run"]("--save-baseline", "--allow-free-models")

    latest = read_result(eval_run, LATEST_FILE)
    assert latest["split"] == "dev"
    assert latest["scored"] == 2
    assert latest["skipped_unanswerable"] == 1
    assert latest["strategies"]["hybrid_rerank"]["hit@5"]["mean"] == 1.0
    assert set(latest["by_source"]) == {"human", "claude"}
    assert set(latest["question_scores"]["bm25"]) == {"q001", "q002"}
    assert read_result(eval_run, BASELINE_FILE) == latest
    assert list(eval_run["results"].glob("retrieval_*_golden_test_dev_questions.jsonl"))
    assert "| hybrid_rerank | 1.000 [1.000, 1.000]" in capsys.readouterr().out


def test_a_second_run_is_compared_with_the_baseline(eval_run, capsys):
    eval_run["run"]("--save-baseline", "--allow-free-models")
    eval_run["run"]("--allow-free-models")

    output = capsys.readouterr().out
    assert "hybrid_rerank hit@5 vs baseline: +0.000" in output
    assert check_gate(read_result(eval_run, LATEST_FILE), read_result(eval_run, BASELINE_FILE)) == []


def test_a_traced_run_is_one_experiment_per_strategy_on_the_golden_dataset(eval_run, hosted_dataset, spans):
    eval_run["run"]("--trace", "--allow-free-models")

    assert [item_id for item_id, _ in hosted_dataset.upserts] == [f"golden_test-q00{number}" for number in range(1, 5)]
    finished = spans()
    roots = [span for span in finished if span.name == "experiment-item-run"]
    assert len(roots) == 4
    for root in roots:
        assert root.parent is None
        assert root.attributes["langfuse.environment"] == "sdk-experiment"
        assert root.attributes["langfuse.experiment.dataset.id"] == FakeLangfuseDatasets.dataset_id
    item_ids = {root.attributes["langfuse.experiment.item.id"] for root in roots}
    assert item_ids == {"golden_test-q001", "golden_test-q002"}
    run_names = {root.attributes["langfuse.experiment.name"] for root in roots}
    assert {name.split("_golden_test_dev_")[1] for name in run_names} == {"bm25", "hybrid_rerank"}
    searches = [span for span in finished if span.name == "keyword-search"]
    assert searches
    assert all(span.attributes["langfuse.environment"] == "sdk-experiment" for span in searches)
    scores = eval_run["scores"]
    assert {score["name"] for score in scores} == {"hit@5", "mrr", "precision@5", "ndcg@5"}
    assert len(scores) == 16
    assert {score["trace_id"] for score in scores} == {format(root.context.trace_id, "032x") for root in roots}


def test_a_traced_run_needs_langfuse_keys(eval_run, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "langfuse_public_key", None)

    with pytest.raises(SystemExit, match="LANGFUSE_PUBLIC_KEY"):
        eval_run["run"]("--trace", "--allow-free-models")

    assert not eval_run["results"].exists()


def test_an_untraced_run_logs_no_tracing_warnings(eval_run, langfuse_client, monkeypatch, caplog):
    resources = LangfuseResourceManager._instances[langfuse_client._resources.public_key]
    monkeypatch.setattr(resources, "tracing_enabled", False)

    with caplog.at_level(logging.WARNING):
        eval_run["run"]("--allow-free-models")

    assert [record.getMessage() for record in caplog.records if record.name.startswith("langfuse")] == []


def test_free_models_are_refused_by_default(eval_run):
    with pytest.raises(SystemExit, match="paid embedder and reranker"):
        eval_run["run"]()


def test_a_silent_fallback_fails_the_run_and_lists_every_failed_question(eval_run):
    eval_run["use"](FakeReranker(fail=True))

    with pytest.raises(SystemExit) as raised:
        eval_run["run"]("--allow-free-models")

    message = str(raised.value)
    assert "q001 with hybrid_rerank failed: Reranking failed" in message
    assert "q002 with hybrid_rerank failed: Reranking failed" in message
    assert not eval_run["results"].exists()
