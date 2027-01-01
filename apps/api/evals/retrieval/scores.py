import math
from collections.abc import Sequence
from dataclasses import dataclass

from evals.questions.cases import Question
from evals.retrieval.matching import holds
from evals.retrieval.results import Passage

TOP = 5
FACT_GRADE = 2
SUPPORTING_GRADE = 1


@dataclass(frozen=True)
class SearchScores:
    hit: bool
    mrr: float
    precision: float
    ndcg: float


def score_search(question: Question, passages: Sequence[Passage]) -> SearchScores:
    top = passages[:TOP]
    needs = [*question.facts, *([evidence] for evidence in question.supporting)]
    grades = [FACT_GRADE] * len(question.facts) + [SUPPORTING_GRADE] * len(question.supporting)
    met = [
        {need for need, options in enumerate(needs) if any(holds(passage, evidence) for evidence in options)}
        for passage in top
    ]
    facts = set(range(len(question.facts)))
    return SearchScores(
        hit=facts <= set().union(*met),
        mrr=next((1 / rank for rank, found in enumerate(met, start=1) if found & facts), 0.0),
        precision=sum(bool(found) for found in met) / TOP,
        ndcg=score_order(met, grades),
    )


def score_order(met: list[set[int]], grades: list[int]) -> float:
    credited: set[int] = set()
    gains = []
    for found in met:
        gains.append(sum(grades[need] for need in found - credited))
        credited |= found
    return min(1.0, discount(gains) / discount(grades[:TOP]))


def discount(gains: list[int]) -> float:
    return sum(gain / math.log2(rank + 1) for rank, gain in enumerate(gains, start=1))
