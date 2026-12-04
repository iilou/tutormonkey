import json
from datetime import datetime
from decimal import Decimal
from uuid import uuid4

import pytest

from app.core.models import Chunk
from app.features.chat import rerank, search
from app.features.chat.schemas import LibraryPassage
from evals import retrieval_eval
from evals.labels import covered_evidence, find_unresolved_evidence
from evals.metrics import first_hit_ranks, ndcg_at, precision_at, recall_at, reciprocal_rank
from evals.report import format_misses
from evals.retrieval_eval import EvalError, evaluate
from tests.fakes import FakeEmbedder, FakeReranker, vector_pointing_at


class PaidEmbedder(FakeEmbedder):
    usd_per_million_tokens = Decimal(1)


def paid_reranker(fail: bool = False) -> FakeReranker:
    return FakeReranker(fail=fail, usd_per_million_tokens=Decimal(1))


@pytest.fixture
def use_models(monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "embedding_daily_limit_usd", Decimal(10))
    monkeypatch.setattr(test_settings, "rerank_daily_limit_usd", Decimal(10))

    def use(embedder: FakeEmbedder, reranker: FakeReranker) -> None:
        monkeypatch.setattr(search, "get_embedder", lambda: embedder)
        monkeypatch.setattr(retrieval_eval, "get_embedder", lambda: embedder)
        monkeypatch.setattr(rerank, "get_reranker", lambda: reranker)
        monkeypatch.setattr(retrieval_eval, "get_reranker", lambda: reranker)

    use(PaidEmbedder(query_position=3), paid_reranker())
    return use


@pytest.fixture
def library(session, create_user, upload_document):
    def build(chunks: list[tuple[str, str]]):
        user_id, headers = create_user()
        documents = {}
        for chunk_index, (title, text) in enumerate(chunks):
            if title not in documents:
                documents[title] = upload_document(headers, title=title)
            chunk = Chunk(
                document_id=documents[title]["id"],
                chunk_index=chunk_index,
                text=text,
                embedding=vector_pointing_at(chunk_index),
                embedding_model=FakeEmbedder.model_name,
                location={"kind": "text", "start": 0, "end": len(text)},
            )
            session.add(chunk)
        session.commit()
        return user_id

    return build


def golden_row(row_id: str, question: str, quotes: list[str], tags: list[str]) -> dict:
    return {
        "id": row_id,
        "question": question,
        "answerable": bool(quotes),
        "evidence": [{"document": "money.txt", "page": None, "quote": quote} for quote in quotes],
        "tags": tags,
    }


MONEY_CHUNKS = [
    ("money.txt", "The quantity theory links money and prices."),
    ("money.txt", "Velocity of money is the turnover rate."),
    ("botany.txt", "Orchids have zygomorphic flowers."),
]
GOLDEN_ROWS = [
    golden_row("q1", "What does the quantity theory link?", ["quantity theory links money"], ["exact-term"]),
    golden_row("q2", "What is the turnover rate of money?", ["turnover   RATE"], ["paraphrase"]),
    golden_row("q3", "What was velocity in 1850?", [], ["unanswerable"]),
]


def test_first_hit_ranks_keeps_the_best_rank_per_evidence_item():
    coverage = [set(), {1}, {0, 1}, {0}]

    assert first_hit_ranks(coverage, evidence_count=3) == [3, 2, None]


def test_recall_counts_each_evidence_item_once():
    coverage = [{0}, {0}, set(), {1}]

    assert recall_at(coverage, evidence_count=2, k=2) == 0.5
    assert recall_at(coverage, evidence_count=2, k=5) == 1.0


def test_precision_counts_every_relevant_chunk():
    coverage = [{0}, {0}, set(), set(), set()]

    assert precision_at(coverage, k=5) == 0.4


def test_reciprocal_rank_uses_the_first_hit():
    assert reciprocal_rank([set(), {0}]) == 0.5
    assert reciprocal_rank([set(), set()]) == 0.0


def test_ndcg_does_not_reward_a_repeated_evidence_hit():
    assert ndcg_at([{0}, {1}], evidence_count=2, k=10) == 1.0
    assert ndcg_at([{0}, {0}, {1}], evidence_count=2, k=10) == pytest.approx(1.5 / 1.6309, abs=1e-4)


def test_covered_evidence_needs_the_same_document_and_the_quote():
    passage = LibraryPassage(
        chunk_id=uuid4(),
        score=0,
        document_id=uuid4(),
        title="money.txt",
        location={},
        text="Money and\n  PRICES move together.",
    )
    evidence = [
        {"document": "money.txt", "quote": "money and prices"},
        {"document": "other.txt", "quote": "money and prices"},
        {"document": "money.txt", "quote": "velocity"},
    ]

    assert covered_evidence(passage, evidence) == {0}


def test_label_check_only_reads_the_users_own_chunks(session, library):
    owner_id = library([("money.txt", "Velocity is stable.")])
    library([("money.txt", "The quantity theory links money and prices.")])
    rows = [
        golden_row("q1", "Link?", ["quantity theory links money"], []),
        golden_row("q2", "Velocity?", ["velocity is stable"], []),
    ]

    unresolved = find_unresolved_evidence(session, owner_id, rows, FakeEmbedder.model_name)

    assert len(unresolved) == 1
    assert unresolved[0].startswith("q1")


def test_label_check_rejects_chunks_from_another_embedding_model(session, library):
    user_id = library(MONEY_CHUNKS)

    unresolved = find_unresolved_evidence(session, user_id, GOLDEN_ROWS[:2], "other-embedder")

    assert len(unresolved) == 2


def test_evaluate_scores_answerable_rows(session, library, use_models):
    user_id = library(MONEY_CHUNKS)

    results, questions = evaluate(session, user_id, GOLDEN_ROWS, ["bm25"])

    assert results["scored"] == 2
    assert results["skipped_unanswerable"] == 1
    assert results["embedding_model"] == FakeEmbedder.model_name
    assert results["strategies"]["bm25"] == {
        "recall@5": 1.0,
        "recall@20": 1.0,
        "recall@50": 1.0,
        "precision@5": 0.2,
        "mrr": 1.0,
        "ndcg@10": 1.0,
    }
    assert results["by_tag"]["exact-term"] == {"count": 1, "recall@5": {"bm25": 1.0}}
    assert "unanswerable" not in results["by_tag"]
    assert [question["id"] for question in questions] == ["q1", "q2"]
    first = questions[0]["strategies"]["bm25"]
    assert first["evidence_ranks"] == [1]
    assert first["top_5"][0] == {"document": "money.txt", "page": None, "relevant": True}
    assert [passage["relevant"] for passage in first["top_5"][1:]] == [False] * (len(first["top_5"]) - 1)
    assert first["scores"]["mrr"] == 1.0


def test_evaluate_refuses_free_models(session, library, use_models):
    user_id = library(MONEY_CHUNKS)
    use_models(FakeEmbedder(), FakeReranker())

    with pytest.raises(EvalError, match="paid"):
        evaluate(session, user_id, GOLDEN_ROWS, ["bm25"])


def test_evaluate_stops_on_evidence_that_matches_no_chunk(session, library, use_models):
    user_id = library(MONEY_CHUNKS)
    rows = [golden_row("q9", "Gold?", ["the gold standard"], [])]

    with pytest.raises(EvalError, match="q9"):
        evaluate(session, user_id, rows, ["bm25"])


def test_evaluate_stops_when_reranking_fails(session, library, use_models):
    user_id = library(MONEY_CHUNKS)
    use_models(PaidEmbedder(query_position=0), paid_reranker(fail=True))

    with pytest.raises(EvalError, match="Reranker is down"):
        evaluate(session, user_id, GOLDEN_ROWS, ["hybrid_rerank"])


def test_main_writes_results_and_prints_tables(session, library, use_models, monkeypatch, tmp_path, capsys):
    user_id = library(MONEY_CHUNKS)
    golden = tmp_path / "golden_v9.jsonl"
    golden.write_text("".join(json.dumps(row) + "\n" for row in GOLDEN_ROWS), encoding="utf-8")
    monkeypatch.setattr(retrieval_eval, "RESULTS_DIRECTORY", tmp_path / "results")

    retrieval_eval.main(["--user", str(user_id), "--golden", str(golden), "--strategies", "bm25", "dense"])

    summaries = list((tmp_path / "results").glob("retrieval_*_golden_v9.json"))
    question_files = list((tmp_path / "results").glob("retrieval_*_golden_v9_questions.jsonl"))
    assert len(summaries) == 1
    assert len(question_files) == 1
    timestamp = summaries[0].name.split("_")[1]
    assert datetime.strptime(timestamp, "%Y-%m-%dT%H%M")
    results = json.loads(summaries[0].read_text(encoding="utf-8"))
    assert results["golden_file"] == "golden_v9.jsonl"
    assert list(results["strategies"]) == ["bm25", "dense"]
    question_lines = question_files[0].read_text(encoding="utf-8").splitlines()
    assert [json.loads(line)["id"] for line in question_lines] == ["q1", "q2"]
    output = capsys.readouterr().out
    assert "| strategy | recall@5 |" in output
    assert "| exact-term | 1 |" in output
    assert "Missed by every strategy in the top 50: none" in output
    assert "Missed by hybrid_rerank" not in output


def test_misses_name_questions_production_ranks_too_low():
    def question(question_id: str, recall_at_5: float, recall_at_50: float) -> dict:
        scores = {"recall@5": recall_at_5, "recall@50": recall_at_50}
        return {"id": question_id, "strategies": {"hybrid_rerank": {"scores": scores}}}

    questions = [question("q1", 1.0, 1.0), question("q2", 0.5, 1.0), question("q3", 0.0, 0.0)]

    misses = format_misses(questions)

    assert "Missed by every strategy in the top 50: q3" in misses
    assert "Missed by hybrid_rerank in the top 5: q2, q3" in misses
