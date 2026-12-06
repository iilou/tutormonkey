import math
from uuid import uuid4

import pytest

from evals.retrieval.metrics import score_question

A, B, C, D, E, F = (uuid4() for _ in range(6))


def test_graded_metrics_match_hand_computed_values():
    scores = score_question([A, B, C], {B: 2, C: 1, D: 2})

    ranked_gain = 2 / math.log2(3) + 1 / math.log2(4)
    ideal_gain = 2 + 2 / math.log2(3) + 1 / math.log2(4)
    assert scores["hit@5"] == 1.0
    assert scores["mrr"] == 0.5
    assert scores["precision@5"] == pytest.approx(2 / 5)
    assert scores["ndcg@5"] == pytest.approx(ranked_gain / ideal_gain)


def test_partial_chunks_count_for_precision_but_not_hits():
    scores = score_question([A, B], {A: 1, C: 2})

    assert scores["hit@5"] == 0.0
    assert scores["mrr"] == 0.0
    assert scores["precision@5"] == pytest.approx(1 / 5)
    assert 0 < scores["ndcg@5"] < 1


def test_only_the_top_five_count():
    scores = score_question([A, B, C, D, E, F], {F: 2})

    assert scores == {"hit@5": 0.0, "mrr": 0.0, "precision@5": 0.0, "ndcg@5": 0.0}


def test_perfect_ranking_scores_one():
    scores = score_question([A, B], {A: 2, B: 1})

    assert scores["hit@5"] == 1.0
    assert scores["mrr"] == 1.0
    assert scores["ndcg@5"] == pytest.approx(1.0)
