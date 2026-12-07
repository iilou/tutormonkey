from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal

from langfuse import Evaluation

from app.core.ai.judges.base import Criterion, Judge, JudgeError, JudgeRequest, get_judge, judge_answer
from app.core.config import settings
from evals.common.experiment import EvalError

CRITERIA: list[Criterion] = ["refusal_correctness", "faithfulness", "citation_correctness", "answer_correctness"]
UNANSWERABLE_CRITERIA = {"refusal_correctness", "faithfulness"}
MISSING_JUDGE_KEY = "The judge needs OPENROUTER_API_KEY. Set it, or pass --no-judge."


@dataclass
class JudgeSpend:
    total: Decimal = Decimal(0)


def judge_result(
    judge: Judge,
    row: dict,
    passages: list[dict],
    answer: str,
    spend: JudgeSpend,
    check_spend: Callable[[], None],
    criteria: list[Criterion] = CRITERIA,
) -> dict[str, dict]:
    chosen = set(criteria)
    if "citation_correctness" in chosen:
        chosen.add("refusal_correctness")
    if not row["answerable"]:
        chosen &= UNANSWERABLE_CRITERIA

    verdicts = {}
    for criterion in CRITERIA:
        if criterion not in chosen:
            continue
        if criterion == "citation_correctness" and not answered(verdicts):
            continue
        request = JudgeRequest(
            criterion=criterion,
            question=row["question"],
            passages=passages,
            answer=answer,
            reference_answer=row["reference_answer"],
            answerable=row["answerable"],
        )
        check_spend()
        verdicts[criterion] = judge_one(judge, request, spend)
    return verdicts


def answered(verdicts: dict[str, dict]) -> bool:
    refusal = verdicts.get("refusal_correctness")
    if refusal is None:
        return False
    return refusal["verdict"] == 1


def judge_one(judge: Judge, request: JudgeRequest, spend: JudgeSpend) -> dict:
    try:
        reply = judge_answer(judge, request)
    except JudgeError as error:
        spend.total += error.cost
        return {
            "verdict": "error",
            "justification": str(error),
            "prompt_version": None,
            "cost_usd": float(error.cost),
        }

    spend.total += reply.cost
    return {
        "verdict": int(reply.verdict),
        "justification": reply.justification,
        "prompt_version": reply.prompt_version,
        "cost_usd": float(reply.cost),
    }


def score_verdicts(*, output: dict, **kwargs) -> list[Evaluation]:
    evaluations = []
    for criterion, verdict in output.get("verdicts", {}).items():
        if verdict["verdict"] == "error":
            continue
        evaluations.append(
            Evaluation(
                name=criterion,
                value=verdict["verdict"],
                data_type="BOOLEAN",
                comment=verdict["justification"],
                metadata={"judge_model": output["judge_model"], "prompt_version": verdict["prompt_version"]},
            )
        )
    return evaluations


def choose_judge() -> Judge:
    if settings.openrouter_api_key is None:
        raise EvalError(MISSING_JUDGE_KEY)
    return get_judge()
