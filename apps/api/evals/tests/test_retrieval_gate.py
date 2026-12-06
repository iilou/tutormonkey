from evals.retrieval.gate import check_gate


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
