from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.credits import CHAT_CREDIT_MESSAGES, find_credit_refusal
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
from app.features.chat.schemas import ChatInput
from app.features.chat.scope import resolve_scope


def start_chat(
    db: Session,
    user_id: UUID,
    conversation_id: UUID,
    chat_input: ChatInput,
    ai: ChatAi,
) -> NewChat:
    model = choose_model(chat_input.model)
    get_owned_conversation(db, user_id, conversation_id)
    document = get_owned_document(db, user_id, chat_input.document_id)
    expected_kind = FILE_TYPES[document.file_type].location_kind
    for passage in chat_input.context:
        if passage.kind != expected_kind:
            raise HTTPException(status_code=422, detail="The selected text doesn't match this document.")
    file_type = document.file_type
    is_indexed = document.index_status == "ready"
    scope = resolve_scope(db, user_id, chat_input, document)

    check_credit(db, user_id, model)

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
        file_type=file_type,
        is_indexed=is_indexed,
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


def choose_model(model_id: str) -> ChatModel:
    model = find_available_chat_model(model_id)
    if model is None:
        raise HTTPException(status_code=422, detail="Choose an available model.")
    return model


def check_credit(db: Session, user_id: UUID, model: ChatModel) -> None:
    is_paid = not model.is_local
    refusal = find_credit_refusal(db, user_id, "llm", is_paid, CHAT_CREDIT_MESSAGES)
    if refusal:
        raise HTTPException(status_code=429, detail=refusal)
