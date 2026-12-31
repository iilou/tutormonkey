from collections.abc import Callable
from decimal import Decimal

from sqlalchemy.orm import Session

from evals.questions.cases import Question
from evals.shared.errors import EvalError
from evals.shared.limits import check_global_limit
from evals.shared.run_files import QuestionResult, Run, RunInfo

MAX_USD = Decimal("2.00")


def choose_question_ids(chosen: list[str] | None, questions: list[Question]) -> list[str]:
    ids = [question.id for question in questions]
    unknown = sorted(set(chosen or []) - set(ids))
    if unknown:
        raise EvalError(f"No such questions: {', '.join(unknown)}")
    if chosen:
        return [question_id for question_id in ids if question_id in chosen]
    return ids


def ask_remaining[Info: RunInfo, Result: QuestionResult](
    db: Session,
    run: Run[Info, Result],
    questions: list[Question],
    ask: Callable[[Question], Result],
    describe: Callable[[Question, Result], str],
    is_local: bool,
) -> None:
    waiting = set(run.info.question_ids) - set(run.results)
    remaining = [question for question in questions if question.id in waiting]
    for position, question in enumerate(remaining, start=1):
        if run.spent_usd >= MAX_USD:
            print(f"Stopped at the ${MAX_USD} cap with {len(remaining) - position + 1} questions left.")
            return
        try:
            check_global_limit(db, is_local)
            result = ask(question)
        except EvalError as error:
            raise EvalError(f"{error}\nFinish the run by adding --resume {run.path}") from None
        run.save(result)
        print(f"{position}/{len(remaining)} {question.id}: {result.problem or describe(question, result)}")
