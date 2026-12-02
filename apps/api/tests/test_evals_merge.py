from pathlib import Path

import pytest

from apps.api.evals.temp.corpus import read_jsonl, write_jsonl
from apps.api.evals.temp.merge_candidates import merge_candidates


def answerable_row(row_id: str, quote: str) -> dict:
    return {
        "id": row_id,
        "question": "How do money and prices relate?",
        "answerable": True,
        "evidence": [{"document": "notes.txt", "page": None, "quote": quote}],
        "reference_answer": "They move together.",
        "tags": ["multi-hop"],
        "source": "claude-generated",
        "verified": False,
    }


def unanswerable_row(row_id: str) -> dict:
    return {
        "id": row_id,
        "question": "What was velocity in 1850?",
        "answerable": False,
        "evidence": [],
        "reference_answer": "The corpus does not say.",
        "tags": ["unanswerable"],
        "source": "claude-generated",
        "verified": False,
    }


def make_corpus(tmp_path: Path) -> Path:
    corpus = tmp_path / "corpus"
    corpus.mkdir()
    (corpus / "notes.txt").write_text("The quantity theory says money and prices move together.", encoding="utf-8")
    return corpus


def test_merge_appends_rows_with_next_ids(tmp_path):
    corpus = make_corpus(tmp_path)
    golden = tmp_path / "golden_v1.jsonl"
    write_jsonl(golden, [{"id": "q001", "candidate_id": "c001"}])
    candidates = tmp_path / "candidates.jsonl"
    write_jsonl(candidates, [answerable_row("h001", "money and prices move together"), unanswerable_row("h002")])

    added = merge_candidates(candidates, golden, corpus)

    rows = read_jsonl(golden)
    assert added == 2
    assert [row["id"] for row in rows] == ["q001", "q002", "q003"]
    assert rows[1]["candidate_id"] == "h001"
    assert rows[1]["verified"] is False
    assert rows[2]["answerable"] is False
    assert rows[2]["evidence"] == []


def test_merge_twice_adds_nothing_the_second_time(tmp_path):
    corpus = make_corpus(tmp_path)
    golden = tmp_path / "golden_v1.jsonl"
    candidates = tmp_path / "candidates.jsonl"
    write_jsonl(candidates, [unanswerable_row("h001")])

    merge_candidates(candidates, golden, corpus)
    added = merge_candidates(candidates, golden, corpus)

    assert added == 0
    assert len(read_jsonl(golden)) == 1


def test_bad_quote_stops_the_whole_merge(tmp_path):
    corpus = make_corpus(tmp_path)
    golden = tmp_path / "golden_v1.jsonl"
    candidates = tmp_path / "candidates.jsonl"
    write_jsonl(candidates, [unanswerable_row("h001"), answerable_row("h002", "money is unrelated to prices")])

    with pytest.raises(ValueError, match="h002"):
        merge_candidates(candidates, golden, corpus)

    assert read_jsonl(golden) == []


def test_answerable_row_without_evidence_is_rejected(tmp_path):
    corpus = make_corpus(tmp_path)
    golden = tmp_path / "golden_v1.jsonl"
    candidates = tmp_path / "candidates.jsonl"
    row = answerable_row("h001", "unused")
    row["evidence"] = []
    write_jsonl(candidates, [row])

    with pytest.raises(ValueError, match="h001"):
        merge_candidates(candidates, golden, corpus)
