import math

DECIMALS = 4


def score_question(coverage: list[set[int]], evidence_count: int) -> dict[str, float]:
    return {
        "recall@5": recall_at(coverage, evidence_count, 5),
        "recall@20": recall_at(coverage, evidence_count, 20),
        "recall@50": recall_at(coverage, evidence_count, 50),
        "precision@5": precision_at(coverage, 5),
        "mrr": reciprocal_rank(coverage),
        "ndcg@10": ndcg_at(coverage, evidence_count, 10),
    }


def mean_scores(scores: list[dict[str, float]]) -> dict[str, float]:
    names = scores[0].keys()
    return {name: mean([score[name] for score in scores]) for name in names}


def mean(values: list[float]) -> float:
    return round(sum(values) / len(values), DECIMALS)


def first_hit_ranks(coverage: list[set[int]], evidence_count: int) -> list[int | None]:
    ranks: list[int | None] = [None] * evidence_count
    for rank, covered in enumerate(coverage, start=1):
        for index in covered:
            if ranks[index] is None:
                ranks[index] = rank
    return ranks


def recall_at(coverage: list[set[int]], evidence_count: int, k: int) -> float:
    found = set().union(*coverage[:k])
    return len(found) / evidence_count


def precision_at(coverage: list[set[int]], k: int) -> float:
    relevant = sum(1 for covered in coverage[:k] if covered)
    return relevant / k


def reciprocal_rank(coverage: list[set[int]]) -> float:
    for rank, covered in enumerate(coverage, start=1):
        if covered:
            return 1 / rank
    return 0.0


def ndcg_at(coverage: list[set[int]], evidence_count: int, k: int) -> float:
    found: set[int] = set()
    actual = 0.0
    for rank, covered in enumerate(coverage[:k], start=1):
        is_new_hit = bool(covered - found)
        if is_new_hit:
            actual += discount(rank)
        found |= covered

    ideal_hits = min(evidence_count, k)
    ideal = sum(discount(rank) for rank in range(1, ideal_hits + 1))
    return actual / ideal


def discount(rank: int) -> float:
    return 1 / math.log2(rank + 1)
