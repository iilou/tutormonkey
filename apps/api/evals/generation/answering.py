import time
from collections.abc import Iterator
from dataclasses import dataclass
from functools import partial
from uuid import UUID

from langfuse import Evaluation
from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatEvent, ChatProvider, ChatRequest, TextDelta
from app.core.ai.chat.models import ChatModel
from app.core.ai.judges.base import Judge
from app.core.model_calls import call_model
from app.features.chat.prompt import HistoryTurn, build_prompt, find_cited_sources, number_evidence
from evals.generation.judging import judge_reply, main_criterion
from evals.generation.results import Answer, Verdict
from evals.questions.cases import Question
from evals.retrieval.results import SHIPPED_STRATEGY, SearchedQuestion
from evals.shared.attempts import Interrupted, try_repeatedly
from evals.shared.experiments import Experiment, Item, pass_or_fail, record
from evals.shared.usage import read_usage


@dataclass(frozen=True)
class AnswerModels:
    chat_model: ChatModel
    provider: ChatProvider
    judge: Judge


class TimedProvider:
    def __init__(self, provider: ChatProvider) -> None:
        self.provider = provider
        self.first_token_seconds: float | None = None
        self.seconds: float | None = None

    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]:
        started = time.perf_counter()
        for event in self.provider.stream(request):
            if self.first_token_seconds is None and isinstance(event, TextDelta):
                self.first_token_seconds = round(time.perf_counter() - started, 3)
            yield event
        self.seconds = round(time.perf_counter() - started, 3)


def answer_question(
    db: Session,
    user_id: UUID,
    models: AnswerModels,
    experiment: Experiment,
    item: Item,
    question: Question,
    searched: SearchedQuestion,
) -> Answer:
    if searched.problem is not None:
        verdict = Verdict(passed=False, justification=searched.problem)
        failed = Answer(id=question.id, problem=searched.problem, verdicts={main_criterion(question): verdict})
        return record(experiment, item, lambda: failed, send_verdicts)
    attempt = partial(answer_once, db, user_id, models, question, searched)
    return record(experiment, item, partial(try_repeatedly, question.id, attempt), send_verdicts)


def answer_once(
    db: Session, user_id: UUID, models: AnswerModels, question: Question, searched: SearchedQuestion
) -> Answer:
    evidence = searched.searches[SHIPPED_STRATEGY].passages
    other_request = searched.rewrite.other_request
    request, sources = build_prompt(
        models.chat_model,
        other_request or question.question,
        [],
        [HistoryTurn(turn.question, turn.answer) for turn in question.history],
        evidence,
        quiz_follows=other_request is not None,
    )
    before = read_usage(db, user_id)
    provider = TimedProvider(models.provider)
    call = call_model(db, user_id, provider, request)
    if call.error is not None:
        raise Interrupted(str(call.error))

    cited = [source.source_id for source in find_cited_sources(call.content, sources)]
    _, sent = number_evidence(evidence)
    return Answer(
        id=question.id,
        answer=call.content,
        was_cut_off=call.was_cut_off,
        cited=cited,
        verdicts=judge_reply(models.judge, question, sent, call.content, bool(cited)),
        usage=read_usage(db, user_id) - before,
        first_token_seconds=provider.first_token_seconds,
        seconds=provider.seconds,
    )


def send_verdicts(answer: Answer) -> list[Evaluation]:
    return [
        pass_or_fail(criterion, verdict.passed, verdict.justification)
        for criterion, verdict in answer.verdicts.items()
        if verdict.passed is not None
    ]
