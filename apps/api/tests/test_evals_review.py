from pathlib import Path

from apps.api.evals.temp.corpus import append_jsonl, read_jsonl, write_jsonl
from apps.api.evals.temp.review_candidates import Review, run_review

PASSAGE = "In the 1970s, stagflation, in which both inflation and unemployment were high, challenged the curve."


def candidate(candidate_id: str) -> dict:
    return {
        "candidate_id": candidate_id,
        "document": "Phillips_curve.pdf",
        "page": 3,
        "chunk_index": 7,
        "chunk_text": PASSAGE,
        "question": "Why did the tradeoff fail?",
        "quote": "both inflation and unemployment were high",
        "answer": "Stagflation.",
        "flags": [],
        "generator": {"model": "claude-haiku-5-5", "seed": 1, "prompt_version": "v1"},
    }


def make_review(tmp_path: Path, answers: list[str], candidates: list[dict]) -> tuple[Review, list[str]]:
    write_jsonl(tmp_path / "candidates.jsonl", candidates)
    corpus = tmp_path / "corpus"
    corpus.mkdir(exist_ok=True)
    (corpus / "notes.txt").write_text("The quantity theory says money and prices move together.", encoding="utf-8")

    remaining = list(answers)
    shown: list[str] = []
    review = Review(tmp_path, corpus, ask=lambda prompt: remaining.pop(0), show=shown.append)
    return review, shown


def test_keep_writes_golden_row_and_decision(tmp_path):
    review, _ = make_review(tmp_path, ["k", "paraphrase,2"], [candidate("c001")])

    run_review(review)

    golden = read_jsonl(tmp_path / "golden_v1.jsonl")
    assert golden == [
        {
            "id": "q001",
            "question": "Why did the tradeoff fail?",
            "answerable": True,
            "evidence": [
                {"document": "Phillips_curve.pdf", "page": 3, "quote": "both inflation and unemployment were high"}
            ],
            "reference_answer": "Stagflation.",
            "tags": ["paraphrase", "numeric"],
            "source": "generated",
            "candidate_id": "c001",
            "verified": True,
        }
    ]
    decisions = read_jsonl(tmp_path / "review_decisions.jsonl")
    assert decisions == [{"candidate_id": "c001", "decision": "keep", "golden_id": "q001", "edited": False}]


def test_drop_writes_only_a_decision(tmp_path):
    review, _ = make_review(tmp_path, ["d", "leaky"], [candidate("c001")])

    run_review(review)

    assert read_jsonl(tmp_path / "golden_v1.jsonl") == []
    assert read_jsonl(tmp_path / "review_decisions.jsonl") == [
        {"candidate_id": "c001", "decision": "drop", "reason": "leaky"}
    ]


def test_review_resumes_after_decided_candidates(tmp_path):
    append_jsonl(tmp_path / "review_decisions.jsonl", {"candidate_id": "c001", "decision": "drop", "reason": "vague"})
    review, shown = make_review(tmp_path, ["q"], [candidate("c001"), candidate("c002")])

    run_review(review)

    assert "1 of 2 candidates left to review." in shown
    assert any(line.startswith("c002") for line in shown)
    assert not any(line.startswith("c001") for line in shown)


def test_edited_quote_must_be_in_passage(tmp_path):
    answers = ["e", "", "a quote that is not there at all", "stagflation, in which both inflation", "", "k", "1"]
    review, shown = make_review(tmp_path, answers, [candidate("c001")])

    run_review(review)

    assert any("not in the passage" in line for line in shown)
    golden = read_jsonl(tmp_path / "golden_v1.jsonl")
    assert golden[0]["evidence"][0]["quote"] == "stagflation, in which both inflation"
    assert read_jsonl(tmp_path / "review_decisions.jsonl")[0]["edited"] is True


def test_tags_are_required_and_checked(tmp_path):
    review, shown = make_review(tmp_path, ["k", "", "made-up", "exact-term"], [candidate("c001")])

    run_review(review)

    assert sum("Pick at least one of" in line for line in shown) == 2
    assert read_jsonl(tmp_path / "golden_v1.jsonl")[0]["tags"] == ["exact-term"]


def test_added_evidence_is_checked_against_the_document(tmp_path):
    answers = [
        "a",
        "1",
        "",
        "money and prices are unrelated",
        "a",
        "1",
        "",
        "money and prices move together",
        "k",
        "cross-document",
    ]
    review, shown = make_review(tmp_path, answers, [candidate("c001")])

    run_review(review)

    assert any("Evidence not added" in line for line in shown)
    evidence = read_jsonl(tmp_path / "golden_v1.jsonl")[0]["evidence"]
    assert evidence[1] == {"document": "notes.txt", "page": None, "quote": "money and prices move together"}
