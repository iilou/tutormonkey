import json
from collections.abc import Iterator

from langfuse import get_client, observe, propagate_attributes
from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatFinished, TextDelta, stream_chat
from app.core.ai.chat.failures import describe_failure
from app.core.config import settings
from app.core.db import open_session
from app.core.model_calls import charge_model_call
from app.core.schemas import CitationOut, QuizRequest
from app.core.search.figures import find_named_figures, put_first
from app.core.search.passages import LibraryPassage
from app.core.search.retrieval import FINAL_LIMIT, Strategy, retrieve
from app.features.chat.conversation import NewChat
from app.features.chat.prompt import build_prompt
from app.features.chat.quiz_context import RecentQuiz, load_recent_quiz
from app.features.chat.quiz_request import NOT_INDEXED_NOTICE, build_quiz_request, describe_quiz
from app.features.chat.reply import ChatDeleted, save_reply
from app.features.chat.scope import has_indexed_chunks
from app.features.chat.understand import ReaderMessage, Understanding, understand_message

OUTPUT_LIMIT_NOTICE = "The reply was cut off because it reached the length limit."
CHAT_DELETED_MESSAGE = "This chat was deleted, so the reply wasn’t saved."


@observe(name="chat-reply", capture_input=False, capture_output=False)
def stream_reply(chat: NewChat) -> Iterator[str]:
    get_client().update_current_span(input=chat.question)
    with propagate_attributes(
        user_id=str(chat.user_id),
        session_id=str(chat.conversation_id),
        trace_name="chat-reply",
    ):
        yield from reply_events(chat)


def reply_events(chat: NewChat) -> Iterator[str]:
    with open_session() as db:
        recent_quiz = load_recent_quiz(db, chat.user_id, chat.conversation_id)
        understanding = understand(db, chat, recent_quiz)

    quiz_request = None
    if understanding.wants_quiz and chat.is_indexed:
        quiz_request = build_quiz_request(understanding, chat.question)
    if understanding.wants_quiz and not understanding.rest:
        yield from intro_events(chat, quiz_request)
        return
    if understanding.wants_quiz and not chat.is_indexed:
        yield server_sent_event("notice", {"detail": NOT_INDEXED_NOTICE})
    question = chat.question
    if understanding.wants_quiz:
        question = understanding.rest
    yield from answer_events(chat, question, understanding.search_query, recent_quiz, quiz_request)


def intro_events(chat: NewChat, quiz_request: QuizRequest | None) -> Iterator[str]:
    intro = NOT_INDEXED_NOTICE
    if quiz_request is not None:
        intro = describe_quiz(quiz_request, chat.file_type)
    try:
        with open_session() as db:
            reply, _ = save_reply(db, chat, intro, "completed", None, [], quiz_request)
            message_id = str(reply.id)
    except ChatDeleted:
        yield server_sent_event("error", {"detail": CHAT_DELETED_MESSAGE})
        return
    describe_reply(chat, intro, "completed", message_id, None)
    yield server_sent_event("delta", {"text": intro})
    yield done_event(message_id, "completed", [], quiz_request is not None)


def answer_events(
    chat: NewChat,
    question: str,
    search_query: str,
    recent_quiz: RecentQuiz | None,
    quiz_request: QuizRequest | None,
) -> Iterator[str]:
    with open_session() as db:
        evidence, notice = find_evidence(db, chat, search_query)
    if notice:
        yield server_sent_event("notice", {"detail": notice})

    request, sources = build_prompt(
        chat.model,
        question,
        chat.context,
        chat.history,
        evidence,
        recent_quiz=recent_quiz.data if recent_quiz else None,
        quiz_follows=quiz_request is not None,
    )

    reply_parts: list[str] = []
    finished: ChatFinished | None = None
    status = "stopped"
    error_message = None
    message_id = None
    cited: list[CitationOut] = []

    try:
        for event in stream_chat(chat.provider, request):
            if isinstance(event, TextDelta):
                reply_parts.append(event.text)
                yield server_sent_event("delta", {"text": event.text})
            else:
                finished = event
        status = "completed"
    except Exception as error:
        status = "failed"
        error_message = describe_failure(error)
    finally:
        content = "".join(reply_parts)
        if status != "completed":
            quiz_request = None
        with open_session() as db:
            charge_model_call(db, chat.user_id, request, content, finished)
            try:
                reply, cited = save_reply(db, chat, content, status, request.prompt_version, sources, quiz_request)
                message_id = str(reply.id)
            except ChatDeleted:
                error_message = CHAT_DELETED_MESSAGE
        describe_reply(chat, content, status, message_id, request.prompt_version)

    if finished is not None and finished.hit_output_limit:
        yield server_sent_event("notice", {"detail": OUTPUT_LIMIT_NOTICE})
    if error_message:
        yield server_sent_event("error", {"detail": error_message})
    if message_id is not None:
        yield done_event(message_id, status, cited, quiz_request is not None)


def understand(db: Session, chat: NewChat, recent_quiz: RecentQuiz | None) -> Understanding:
    message = ReaderMessage(
        question=chat.question,
        context=chat.context,
        history=chat.history,
        page=chat.page,
        quiz_question=recent_quiz.newest_question if recent_quiz else None,
    )
    return understand_message(db, chat.user_id, chat.provider, chat.model, message)


def find_evidence(
    db: Session, chat: NewChat, search_query: str, strategy: Strategy = "hybrid_rerank"
) -> tuple[list[LibraryPassage] | None, str | None]:
    if not settings.library_search_enabled or chat.scope.name == "none":
        return None, None

    document_ids = chat.scope.document_ids
    is_limited = document_ids is not None
    if is_limited and not has_indexed_chunks(db, document_ids):
        return None, chat.scope.empty_notice
    figures = find_named_figures(db, chat.user_id, [chat.question, search_query], chat.document_id, document_ids)
    passages, notice = retrieve(
        db,
        chat.user_id,
        chat.retrieval,
        search_query,
        strategy=strategy,
        document_ids=document_ids,
    )
    return put_first(figures, passages, FINAL_LIMIT), notice


def describe_reply(
    chat: NewChat, content: str, status: str, message_id: str | None, prompt_version: str | None
) -> None:
    get_client().update_current_span(
        output=content,
        metadata={
            "model": chat.model.id,
            "status": status,
            "prompt_version": prompt_version,
            "message_id": message_id,
            "scope": chat.scope.name,
        },
    )


def done_event(message_id: str, status: str, cited: list[CitationOut], has_quiz: bool) -> str:
    done = {
        "message_id": message_id,
        "status": status,
        "citations": [citation.model_dump(mode="json") for citation in cited],
        "has_quiz": has_quiz,
    }
    return server_sent_event("done", done)


def server_sent_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"
