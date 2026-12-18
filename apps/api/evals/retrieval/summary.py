from evals.retrieval.metrics import METRICS
from evals.retrieval.stats import bootstrap_ci

GROUP_METRIC = "hit@5"


def summarize(rows: list[dict], results_by_strategy: dict[str, list[dict]]) -> dict:
    question_scores = {}
    for strategy, results in results_by_strategy.items():
        question_scores[strategy] = {row["id"]: result["scores"] for row, result in zip(rows, results, strict=True)}

    strategies = {}
    for strategy, scores in question_scores.items():
        intervals = {}
        for metric in METRICS:
            intervals[metric] = bootstrap_ci([score[metric] for score in scores.values()])
        strategies[strategy] = intervals

    return {
        "strategies": strategies,
        "by_tag": summarize_groups(rows, question_scores, "tags"),
        "by_source": summarize_groups(rows, question_scores, "source"),
        "question_scores": question_scores,
    }


def summarize_groups(rows: list[dict], question_scores: dict[str, dict], field: str) -> dict:
    names = sorted({name for row in rows for name in groups_of(row, field)})
    summary = {}
    for name in names:
        ids = [row["id"] for row in rows if name in groups_of(row, field)]
        values = {}
        for strategy, scores in question_scores.items():
            values[strategy] = bootstrap_ci([scores[question_id][GROUP_METRIC] for question_id in ids])
        summary[name] = {"count": len(ids), GROUP_METRIC: values}
    return summary


def groups_of(row: dict, field: str) -> list[str]:
    value = row[field]
    if isinstance(value, list):
        return value
    return [value]


def describe_questions(rows: list[dict], results_by_strategy: dict[str, list[dict]]) -> list[dict]:
    questions = []
    for position, row in enumerate(rows):
        results = {strategy: results[position] for strategy, results in results_by_strategy.items()}
        questions.append(
            {
                "id": row["id"],
                "question": row["question"],
                "tags": row["tags"],
                "source": row["source"],
                "strategies": results,
            }
        )
    return questions
