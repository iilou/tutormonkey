import json
import logging
from collections.abc import Iterator
from dataclasses import dataclass
from itertools import pairwise
from uuid import UUID

from fastapi import HTTPException
from langfuse import get_client, observe, propagate_attributes
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai.chat.base import (
    FAILED_MESSAGE,
    ChatFinished,
    ChatProviderError,
    ChatRequest,
    TextDelta,
    get_chat_provider,
    stream_chat,
)
from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.config import settings
from app.core.db import open_session
from app.core.models import Citation, Conversation, Document, Message
from app.core.schemas import CitationOut
from app.core.usage import record_usage, spent_today
from app.features.chat.prompt import HistoryTurn, build_prompt, estimate_tokens, find_cited_sources
from app.features.chat.retrieval import retrieve
from app.features.chat.rewrite import rewrite_query
from app.features.chat.schemas import ChatInput, LibraryPassage, ReaderPassage

OUTPUT_LIMIT_NOTICE = "The reply was cut off because it reached the length limit."

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class NewChat:
    user_id: UUID
    conversation_id: UUID
    model: ChatModel
    question: str
    context: list[dict]
    stored_context: list[dict]
    history: list[HistoryTurn]


def start_chat(db: Session, user_id: UUID, conversation_id: UUID, chat_input: ChatInput) -> NewChat:
    model = find_available_chat_model(chat_input.model)
    if model is None:
        raise HTTPException(status_code=422, detail="Choose an available model.")

    get_owned_conversation(db, user_id, conversation_id)
    document = get_owned_document(db, user_id, chat_input.document_id)
    for passage in chat_input.context:
        if passage.kind != document.file_type:
            raise HTTPException(status_code=422, detail="The selected text doesn't match this document.")

    if not model.is_local:
        spent = spent_today(db, "chat", user_id=user_id)
        if spent >= settings.chat_daily_limit_usd:
            raise HTTPException(
                status_code=429, detail="You've reached today's chat budget. It resets at midnight UTC."
            )

    context = describe_context(chat_input.context, document)
    stored_context = store_context(chat_input.context, document)
    history = load_history(db, conversation_id)
    question = Message(
        conversation_id=conversation_id,
        role="user",
        content=chat_input.question,
        status="completed",
        reader_context=stored_context,
    )
    db.add(question)
    db.commit()

    return NewChat(
        user_id=user_id,
        conversation_id=conversation_id,
        model=model,
        question=chat_input.question,
        context=context,
        stored_context=stored_context,
        history=history,
    )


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
        evidence, notice = find_evidence(db, chat)
        if notice:
            yield server_sent_event("notice", {"detail": notice})

        request, sources = build_prompt(chat.model, chat.question, chat.context, chat.history, evidence)

        reply_parts: list[str] = []
        finished: ChatFinished | None = None
        status = "stopped"
        error_message = None

        try:
            for event in stream_chat(get_chat_provider(chat.model), request):
                if isinstance(event, TextDelta):
                    reply_parts.append(event.text)
                    yield server_sent_event("delta", {"text": event.text})
                else:
                    finished = event
            status = "completed"
        except ChatProviderError as error:
            status = "failed"
            error_message = str(error)
        except Exception:
            logger.exception("Chat reply failed.")
            status = "failed"
            error_message = FAILED_MESSAGE
        finally:
            content = "".join(reply_parts)
            reply, cited = save_reply(db, chat, request, content, status, finished, sources)
            get_client().update_current_span(
                output=content,
                metadata={
                    "model": chat.model.id,
                    "status": status,
                    "prompt_version": request.prompt_version,
                    "message_id": str(reply.id),
                },
            )

        if finished is not None and finished.hit_output_limit:
            yield server_sent_event("notice", {"detail": OUTPUT_LIMIT_NOTICE})
        if error_message:
            yield server_sent_event("error", {"detail": error_message})

        done = {
            "message_id": str(reply.id),
            "status": status,
            "citations": [citation.model_dump(mode="json") for citation in cited],
        }
        yield server_sent_event("done", done)


def find_evidence(db: Session, chat: NewChat) -> tuple[list[LibraryPassage], str | None]:
    if not settings.library_search_enabled:
        return [], None
    query = rewrite_query(db, chat.user_id, chat.model, chat.question, chat.context, chat.history)
    return retrieve(db, chat.user_id, query, strategy="hybrid_rerank")


@observe(name="save-reply", capture_input=False, capture_output=False)
def save_reply(
    db: Session,
    chat: NewChat,
    request: ChatRequest,
    content: str,
    status: str,
    finished: ChatFinished | None,
    sources: list[CitationOut],
) -> tuple[Message, list[CitationOut]]:
    cited = find_cited_sources(content, sources)
    reply = Message(
        conversation_id=chat.conversation_id,
        role="assistant",
        content=content,
        status=status,
        model=chat.model.id,
        prompt_version=request.prompt_version,
        reader_context=chat.stored_context,
    )
    db.add(reply)
    db.flush()
    for position, source in enumerate(cited):
        citation = Citation(
            message_id=reply.id,
            document_id=source.document_id,
            position=position,
            source_id=source.source_id,
            location=source.location.model_dump(),
        )
        db.add(citation)

    input_tokens, output_tokens = count_tokens(request, content, finished)
    record_usage(
        db,
        user_id=chat.user_id,
        kind="chat",
        model=chat.model.id,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cost=chat.model.cost(input_tokens, output_tokens),
    )
    db.commit()

    get_client().update_current_span(output={"status": status})
    return reply, cited


def count_tokens(request: ChatRequest, content: str, finished: ChatFinished | None) -> tuple[int, int]:
    if finished is not None:
        return finished.input_tokens, finished.output_tokens
    prompt_text = request.instructions + "".join(message.content for message in request.messages)
    return estimate_tokens(prompt_text), estimate_tokens(content)


def get_owned_conversation(db: Session, user_id: UUID, conversation_id: UUID) -> Conversation:
    query = select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user_id)
    conversation = db.scalar(query)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conversation


def get_owned_document(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = db.get(Document, document_id)
    if document is None or document.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


def describe_context(context: list[ReaderPassage], document: Document) -> list[dict]:
    return [{"document": document.display_name, **passage.model_dump()} for passage in context]


def store_context(context: list[ReaderPassage], document: Document) -> list[dict]:
    return [{**passage.model_dump(), "document_id": str(document.id)} for passage in context]


def load_history(db: Session, conversation_id: UUID) -> list[HistoryTurn]:
    query = (
        select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at.desc()).limit(40)
    )
    messages = list(reversed(db.scalars(query).all()))

    turns = []
    for question, answer in pairwise(messages):
        is_question = question.role == "user"
        is_good_answer = answer.role == "assistant" and answer.status == "completed"
        if is_question and is_good_answer:
            turns.append(HistoryTurn(question=question.content, answer=answer.content))
    return turns


def server_sent_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"
