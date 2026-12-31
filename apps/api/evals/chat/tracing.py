from collections.abc import Callable

from langfuse import Langfuse, get_client, propagate_attributes

from evals.chat.results import Result, Run
from evals.chat.scoring import is_answerable
from evals.chat.search_scores import SearchScores, score_search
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
            "facts": [[evidence.model_dump() for evidence in fact] for fact in question.facts],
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
        if is_answerable(question):
            send_search_scores(langfuse, score_search(question, result.passages))
        if not run.info.is_retrieval_only:
            send_answer_scores(langfuse, result)
    return result


def send_search_scores(langfuse: Langfuse, scores: SearchScores) -> None:
    langfuse.score_current_trace(name="hit@5", value=int(scores.hit), data_type="BOOLEAN")
    for name, value in (("mrr", scores.mrr), ("precision@5", scores.precision), ("ndcg@5", scores.ndcg)):
        langfuse.score_current_trace(name=name, value=value, data_type="NUMERIC")


def send_answer_scores(langfuse: Langfuse, result: Result) -> None:
    if result.problem is not None:
        langfuse.score_current_trace(name="correct", value=0, data_type="BOOLEAN", comment=result.problem)
    for criterion, verdict in result.verdicts.items():
        if verdict.passed is not None:
            name = "correct" if criterion in ("answer_correctness", "refusal_correctness") else criterion
            langfuse.score_current_trace(
                name=name, value=int(verdict.passed), data_type="BOOLEAN", comment=verdict.justification
            )
