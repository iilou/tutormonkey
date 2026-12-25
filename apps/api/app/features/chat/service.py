import json
import logging
from collections.abc import Iterator
from uuid import UUID

from fastapi import HTTPException
from langfuse import get_client, observe, propagate_attributes
from sqlalchemy.orm import Session

from app.core.ai.chat.base import (
    FAILED_MESSAGE,
    ChatFinished,
    ChatProviderError,
    TextDelta,
    stream_chat,
)
from app.core.ai.chat.models import find_available_chat_model
from app.core.config import settings
from app.core.credits import CreditMessages, find_credit_refusal
from app.core.db import open_session
from app.core.file_types import FILE_TYPES
from app.core.models import Message
from app.features.chat.ai import ChatAi
from app.features.chat.conversation import (
    NewChat,
    describe_context,
    get_owned_conversation,
    get_owned_document,
    load_history,
    store_context,
)
from app.features.chat.prompt import build_prompt
from app.features.chat.reply import save_reply
from app.features.chat.retrieval import retrieve
from app.features.chat.rewrite import rewrite_query
from app.features.chat.schemas import ChatInput, LibraryPassage
from app.features.chat.scope import has_indexed_chunks, resolve_scope

OUTPUT_LIMIT_NOTICE = "The reply was cut off because it reached the length limit."
CHAT_CREDIT_MESSAGES = CreditMessages(
    global_limit="TutorMonkey reached today's AI limit. It resets at midnight UTC.",
    out_of_credit="You're out of chat credit. It refills by $0.20 at midnight UTC.",
)

logger = logging.getLogger(__name__)


def start_chat(
    db: Session,
    user_id: UUID,
    conversation_id: UUID,
    chat_input: ChatInput,
    ai: ChatAi,
) -> NewChat:
    model = find_available_chat_model(chat_input.model)
    if model is None:
        raise HTTPException(status_code=422, detail="Choose an available model.")

    get_owned_conversation(db, user_id, conversation_id)
    document = get_owned_document(db, user_id, chat_input.document_id)
    expected_kind = FILE_TYPES[document.file_type].location_kind
    for passage in chat_input.context:
        if passage.kind != expected_kind:
            raise HTTPException(status_code=422, detail="The selected text doesn't match this document.")
    scope = resolve_scope(db, user_id, chat_input, document)

    is_paid = not model.is_local
    refusal = find_credit_refusal(db, user_id, "llm", is_paid, CHAT_CREDIT_MESSAGES)
    if refusal:
        raise HTTPException(status_code=429, detail=refusal)

    context = describe_context(chat_input.context, document)
    stored_context = store_context(chat_input.context, document)
    history = load_history(db, conversation_id)
    question = Message(
        conversation_id=conversation_id,
        role="user",
        content=chat_input.question,
        status="completed",
        reader_context=stored_context,
        document_id=document.id,
        page=chat_input.page,
    )
    db.add(question)
    db.commit()

    return NewChat(
        user_id=user_id,
        conversation_id=conversation_id,
        document_id=chat_input.document_id,
        page=chat_input.page,
        model=model,
        provider=ai.provider_for(model),
        retrieval=ai.retrieval,
        question=chat_input.question,
        context=context,
        stored_context=stored_context,
        history=history,
        scope=scope,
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
        for event in stream_chat(chat.provider, request):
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
        with open_session() as db:
            reply, cited = save_reply(db, chat, request, content, status, finished, sources)
            message_id = str(reply.id)
        get_client().update_current_span(
            output=content,
            metadata={
                "model": chat.model.id,
                "status": status,
                "prompt_version": request.prompt_version,
                "message_id": message_id,
                "scope": chat.scope.name,
            },
        )

    if finished is not None and finished.hit_output_limit:
        yield server_sent_event("notice", {"detail": OUTPUT_LIMIT_NOTICE})
    if error_message:
        yield server_sent_event("error", {"detail": error_message})

    done = {
        "message_id": message_id,
        "status": status,
        "citations": [citation.model_dump(mode="json") for citation in cited],
    }
    yield server_sent_event("done", done)


def find_evidence(db: Session, chat: NewChat) -> tuple[list[LibraryPassage], str | None]:
    if not settings.library_search_enabled:
        return [], None
    if chat.scope.name == "none":
        return [], None

    document_ids = chat.scope.document_ids
    is_limited = document_ids is not None
    if is_limited and not has_indexed_chunks(db, document_ids):
        return [], chat.scope.empty_notice

    query = rewrite_query(
        db,
        chat.user_id,
        chat.provider,
        chat.model,
        chat.question,
        chat.context,
        chat.history,
    )
    return retrieve(
        db,
        chat.user_id,
        chat.retrieval,
        query,
        strategy="hybrid_rerank",
        document_ids=document_ids,
    )


def server_sent_event(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"
