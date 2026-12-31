from app.core.ai.judges.base import Criterion, Judge, JudgeError, JudgeRequest, judge_answer
from evals.generation.results import Verdict
from evals.questions.cases import Question
from evals.shared.groups import is_answerable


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
    main = main_criterion(question)
    if is_answerable(question) and has_citations:
        return [main, "faithfulness", "citation_correctness"]
    return [main, "faithfulness"]


def main_criterion(question: Question) -> Criterion:
    return "answer_correctness" if is_answerable(question) else "refusal_correctness"


def judge_one(judge: Judge, request: JudgeRequest) -> Verdict:
    try:
        reply = judge_answer(judge, request)
    except JudgeError as error:
        return Verdict(passed=None, justification=str(error), cost_usd=error.cost)
    return Verdict(passed=reply.verdict, justification=reply.justification, cost_usd=reply.cost)
