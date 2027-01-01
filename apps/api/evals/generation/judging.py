from app.core.ai.judges.base import Coverage, Criterion, Judge, JudgeError, JudgeRequest, judge_answer
from evals.generation.results import Verdict
from evals.questions.cases import Category, Question
from evals.shared.groups import is_answerable

GAPS: dict[Category, Coverage] = {Category.NO_ANSWER: "nothing", Category.PARTLY_COVERED: "part"}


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
            covered=GAPS.get(question.category, "everything"),
        )
        verdicts[criterion] = judge_one(judge, request)
    return verdicts


def choose_criteria(question: Question, has_citations: bool) -> list[Criterion]:
    criteria = [main_criterion(question), "faithfulness"]
    return [*criteria, "citation_correctness"] if has_citations else criteria


def main_criterion(question: Question) -> Criterion:
    return "answer_correctness" if is_answerable(question) else "gap_disclosure"


def judge_one(judge: Judge, request: JudgeRequest) -> Verdict:
    try:
        reply = judge_answer(judge, request)
    except JudgeError as error:
        return Verdict(passed=None, justification=str(error), cost_usd=error.cost)
    return Verdict(passed=reply.verdict, justification=reply.justification, cost_usd=reply.cost)
