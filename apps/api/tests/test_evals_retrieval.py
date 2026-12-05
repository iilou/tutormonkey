import json
from decimal import Decimal

import pytest

from app.core.models import Chunk
from app.features.chat import rerank, search
from evals import retrieval
from evals.gate import BASELINE_FILE, LATEST_FILE, check_gate
from tests.fakes import FakeEmbedder, FakeReranker, vector_pointing_at

ORCHID = "Zygomorphic orchid flowers are bilaterally symmetric."
CELL = "The mitochondria is the powerhouse of the cell."


@pytest.fixture
def eval_run(session, create_user, upload_document, tmp_path, monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "tracing_enabled", False)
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
    return {"run": run, "use": use, "results": tmp_path / "results"}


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


def test_free_models_are_refused_by_default(eval_run):
    with pytest.raises(SystemExit, match="paid embedder and reranker"):
        eval_run["run"]()


def test_a_silent_fallback_fails_the_run(eval_run):
    eval_run["use"](FakeReranker(fail=True))

    with pytest.raises(SystemExit, match="q001 with hybrid_rerank failed: Reranking failed"):
        eval_run["run"]("--allow-free-models")


def summary(hit: float, golden_file: str = "golden_v2.jsonl", split: str = "dev") -> dict:
    return {"golden_file": golden_file, "split": split, "strategies": {"hybrid_rerank": {"hit@5": {"mean": hit}}}}


def test_gate_passes_above_the_floor_without_a_big_drop():
    assert check_gate(summary(0.80), summary(0.84)) == []
    assert check_gate(summary(0.75), summary(0.80)) == []
    assert check_gate(summary(0.72), None) == []


def test_gate_fails_below_the_floor():
    assert check_gate(summary(0.69), None) == ["hybrid_rerank hit@5 is 0.690, below the 0.70 floor."]


def test_gate_fails_on_a_drop_from_the_baseline():
    failures = check_gate(summary(0.80), summary(0.86))

    assert failures == ["hybrid_rerank hit@5 dropped 0.060 from the baseline's 0.860 (the most allowed is 0.05)."]


def test_gate_fails_when_the_baseline_used_other_questions():
    failures = check_gate(summary(0.80), summary(0.80, split="test"))

    assert "Refresh the baseline with --save-baseline." in failures[0]
