import math
from uuid import UUID

K = 5
ESSENTIAL_GRADE = 2
METRICS = ("hit@5", "mrr", "precision@5", "ndcg@5")


def score_question(ranked_ids: list[UUID], grades: dict[UUID, int]) -> dict[str, float]:
    ranked_grades = [grades.get(chunk_id, 0) for chunk_id in ranked_ids[:K]]
    ideal_grades = sorted(grades.values(), reverse=True)[:K]
    return {
        "hit@5": hit(ranked_grades),
        "mrr": reciprocal_rank(ranked_grades),
        "precision@5": precision(ranked_grades),
        "ndcg@5": ndcg(ranked_grades, ideal_grades),
    }


def hit(ranked_grades: list[int]) -> float:
    is_hit = any(grade >= ESSENTIAL_GRADE for grade in ranked_grades)
    return float(is_hit)


def reciprocal_rank(ranked_grades: list[int]) -> float:
    for rank, grade in enumerate(ranked_grades, start=1):
        if grade >= ESSENTIAL_GRADE:
            return 1 / rank
    return 0.0


def precision(ranked_grades: list[int]) -> float:
    relevant = sum(1 for grade in ranked_grades if grade >= 1)
    return relevant / K


def ndcg(ranked_grades: list[int], ideal_grades: list[int]) -> float:
    ideal = discounted_gain(ideal_grades)
    if ideal == 0:
        return 0.0
    return discounted_gain(ranked_grades) / ideal


def discounted_gain(grades: list[int]) -> float:
    return sum(grade / math.log2(rank + 1) for rank, grade in enumerate(grades, start=1))
