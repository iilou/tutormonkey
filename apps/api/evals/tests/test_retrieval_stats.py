import pytest

from evals.retrieval.stats import bootstrap_ci, paired_difference

HITS = [1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1]


def test_bootstrap_is_deterministic_and_brackets_the_mean():
    first = bootstrap_ci(HITS)
    second = bootstrap_ci(HITS)

    assert first == second
    assert first["mean"] == 0.75
    assert first["low"] < first["mean"] < first["high"]
    assert 0 <= first["low"] and first["high"] <= 1


def test_constant_values_have_no_spread():
    assert bootstrap_ci([1, 1, 1]) == {"mean": 1.0, "low": 1.0, "high": 1.0}


def test_empty_values_are_refused():
    with pytest.raises(ValueError):
        bootstrap_ci([])


def test_paired_difference_lines_up_questions_by_id():
    before = {"q1": 1, "q2": 0, "q3": 1, "q4": 0}
    after = {"q1": 1, "q2": 1, "q3": 1, "q4": 1, "q5": 0}

    difference = paired_difference(after, before)

    assert difference["questions"] == 4
    assert difference["mean"] == 0.5
    assert paired_difference(before, before)["mean"] == 0


def test_paired_difference_without_shared_questions_is_none():
    assert paired_difference({"q1": 1}, {"q2": 1}) is None
