import logging
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from functools import partial
from uuid import uuid4

from langfuse import get_client
from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatEvent, ChatProvider, ChatRequest
from app.core.ai.chat.models import ChatModel
from app.core.index_status import READY
from app.core.models import Document
from app.core.search.retrieval import Strategy
from app.features.chat.ai import ChatAi
from app.features.chat.conversation import NewChat
from app.features.chat.prompt import HistoryTurn
from app.features.chat.reply_events import find_evidence, understand
from app.features.chat.schemas import RetryInput
from app.features.chat.scope import resolve_scope
from evals.questions.cases import Question
from evals.retrieval.chunks import describe_passages
from evals.retrieval.results import STRATEGIES, Rewrite, Search, SearchedQuestion
from evals.retrieval.tracing import record_search
from evals.shared.attempts import Interrupted, try_repeatedly
from evals.shared.experiments import Experiment, Item
from evals.shared.library import Library
from evals.shared.usage import read_usage

QUIZ_PROBLEM = "The app read the question as a request for a quiz."

search_logger = logging.getLogger("app.core.search")


@dataclass(frozen=True)
class SearchModels:
    chat_model: ChatModel
    ai: ChatAi


class WatchedProvider:
    def __init__(self, provider: ChatProvider) -> None:
        self.provider = provider
        self.error: Exception | None = None

    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]:
        try:
            yield from self.provider.stream(request)
        except Exception as error:
            self.error = error
            raise


class WarningCollector(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.WARNING)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


def search_question(
    db: Session,
    library: Library,
    models: SearchModels,
    experiments: dict[Strategy, Experiment],
    item: Item,
    question: Question,
) -> SearchedQuestion:
    document = library.documents[question.opened.document]
    provider = WatchedProvider(models.ai.provider_for(models.chat_model))
    chat = open_chat(db, library, models, provider, question, document)
    rewrite = rewrite_question(db, chat, provider, question, document)

    def find(strategy: Strategy) -> Search:
        if rewrite.problem is not None:
            return Search()
        return try_repeatedly(question.id, partial(search, db, library, chat, rewrite.search_query, strategy))

    searches = {
        strategy: record_search(experiments[strategy], item, question, partial(find, strategy))
        for strategy in STRATEGIES
    }
    return SearchedQuestion(id=question.id, problem=rewrite.problem, rewrite=rewrite, searches=searches)


def rewrite_question(
    db: Session, chat: NewChat, provider: WatchedProvider, question: Question, document: Document
) -> Rewrite:
    if document.index_status != READY:
        return Rewrite(problem=f"{document.title} isn't indexed: {document.index_error}")
    with get_client().start_as_current_observation(name="eval-rewrite", input=question.question):
        return try_repeatedly(question.id, partial(rewrite_once, db, chat, provider))


def rewrite_once(db: Session, chat: NewChat, provider: WatchedProvider) -> Rewrite:
    before = read_usage(db, chat.user_id)
    provider.error = None
    understanding = understand(db, chat, None)
    if provider.error is not None:
        raise Interrupted(str(provider.error))
    asks_only_for_quiz = understanding.wants_quiz and not understanding.rest
    return Rewrite(
        problem=QUIZ_PROBLEM if asks_only_for_quiz else None,
        search_query=understanding.search_query,
        other_request=understanding.rest if understanding.wants_quiz else None,
        usage=read_usage(db, chat.user_id) - before,
    )


def search(db: Session, library: Library, chat: NewChat, query: str, strategy: Strategy) -> Search:
    before = read_usage(db, chat.user_id)
    with stop_on_search_warnings():
        started = time.perf_counter()
        evidence, notice = find_evidence(db, chat, query, strategy)
        seconds = time.perf_counter() - started
        if notice:
            raise Interrupted(notice)
    return Search(
        passages=describe_passages(db, library, evidence),
        seconds=round(seconds, 3),
        usage=read_usage(db, chat.user_id) - before,
    )


def open_chat(
    db: Session,
    library: Library,
    models: SearchModels,
    provider: ChatProvider,
    question: Question,
    document: Document,
) -> NewChat:
    model = models.chat_model
    return NewChat(
        user_id=library.user_id,
        conversation_id=uuid4(),
        document_id=document.id,
        file_type=document.file_type,
        is_indexed=True,
        page=question.opened.page,
        model=model,
        provider=provider,
        retrieval=models.ai.retrieval,
        question=question.question,
        context=[],
        stored_context=[],
        history=[HistoryTurn(turn.question, turn.answer) for turn in question.history],
        scope=resolve_scope(db, library.user_id, RetryInput(model=model.id, scope="course"), document),
    )


@contextmanager
def stop_on_search_warnings() -> Iterator[None]:
    collector = WarningCollector()
    search_logger.addHandler(collector)
    try:
        yield
    finally:
        search_logger.removeHandler(collector)
    if collector.messages:
        raise Interrupted("; ".join(collector.messages))
