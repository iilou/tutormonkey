from collections.abc import Callable

from langfuse import Langfuse, get_client, propagate_attributes

from evals.chat.results import Result, Run
from evals.questions.cases import Question

TRACE_NAME = "eval-question"


def trace_question(run: Run, question: Question, ask: Callable[[], Result]) -> Result:
    langfuse = get_client()
    observation_context = langfuse.start_as_current_observation(
        name=TRACE_NAME,
        input=question.question,
        metadata={
            "question_id": question.id,
            "opened": question.opened.model_dump(),
            "pages": [[page.model_dump() for page in acceptable] for acceptable in question.pages],
            "reference_answer": question.reference_answer,
            "parser": run.info.parser,
            "model": run.info.model,
        },
    )
    with (
        observation_context as observation,
        propagate_attributes(
            session_id=run.path.stem,
            trace_name=TRACE_NAME,
            tags=["eval", run.info.parser, question.category.value],
        ),
    ):
        result = ask()
        observation.update(output=result.answer or result.problem)
        send_scores(langfuse, result)
    return result


def send_scores(langfuse: Langfuse, result: Result) -> None:
    if result.page_found is not None:
        langfuse.score_current_trace(name="page_found", value=int(result.page_found), data_type="BOOLEAN")
    if result.problem is not None:
        langfuse.score_current_trace(name="correct", value=0, data_type="BOOLEAN", comment=result.problem)
    for criterion, verdict in result.verdicts.items():
        if verdict.passed is not None:
            name = "correct" if criterion in ("answer_correctness", "refusal_correctness") else criterion
            langfuse.score_current_trace(
                name=name, value=int(verdict.passed), data_type="BOOLEAN", comment=verdict.justification
            )
