from decimal import Decimal

from app.core.ai.judges.base import Criterion, Judge, JudgeError, JudgeRequest, judge_answer
from evals.chat.results import Verdict
from evals.chat.scoring import is_answerable
from evals.questions.cases import Question


def judge_reply(
    judge: Judge, question: Question, passages: list[dict], answer: str, has_citations: bool
) -> dict[Criterion, Verdict]:
    verdicts = {}
    for criterion in choose_criteria(question, has_citations):
        request = JudgeRequest(
            criterion=criterion,
            question=question.question,
            passages=passages,
            answer=answer,
            reference_answer=question.reference_answer,
            answerable=is_answerable(question),
        )
        verdicts[criterion] = judge_one(judge, request)
    return verdicts


def choose_criteria(question: Question, has_citations: bool) -> list[Criterion]:
    if not is_answerable(question):
        return ["refusal_correctness", "faithfulness"]
    if not has_citations:
        return ["answer_correctness", "faithfulness"]
    return ["answer_correctness", "faithfulness", "citation_correctness"]


def judge_one(judge: Judge, request: JudgeRequest) -> Verdict:
    try:
        reply = judge_answer(judge, request)
    except JudgeError as error:
        return Verdict(passed=None, justification=str(error), cost_usd=error.cost)
    return Verdict(passed=reply.verdict, justification=reply.justification, cost_usd=reply.cost)


def judging_cost(verdicts: dict[Criterion, Verdict]) -> Decimal:
    return sum((verdict.cost_usd for verdict in verdicts.values()), Decimal(0))
