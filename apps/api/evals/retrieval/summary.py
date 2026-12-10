from evals.common.stats import bootstrap_ci
from evals.retrieval.metrics import METRICS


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
        "question_scores": question_scores,
    }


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
