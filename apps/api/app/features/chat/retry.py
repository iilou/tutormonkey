from uuid import UUID

from fastapi import HTTPException
from pydantic import TypeAdapter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Message
from app.features.chat.ai import ChatAi
from app.features.chat.conversation import (
    NewChat,
    describe_context,
    get_owned_conversation,
    get_owned_document,
    load_history,
)
from app.features.chat.schemas import ReaderPassage, RetryInput
from app.features.chat.scope import resolve_scope
from app.features.chat.service import check_credit, choose_model

NOT_NEWEST_MESSAGE = "Only the newest question can be tried again."
HAS_QUIZ_MESSAGE = "This reply has a quiz, so it can’t be replaced."
NO_DOCUMENT_MESSAGE = "The document you asked about was deleted. Ask a new question instead."

stored_passages = TypeAdapter(list[ReaderPassage])


def start_retry(
    db: Session,
    user_id: UUID,
    conversation_id: UUID,
    question_id: UUID,
    retry_input: RetryInput,
    ai: ChatAi,
) -> NewChat:
    model = choose_model(retry_input.model)
    get_owned_conversation(db, user_id, conversation_id)
    question, reply = load_newest_turn(db, conversation_id, question_id)
    if reply is not None and reply.quiz_request is not None:
        raise HTTPException(status_code=409, detail=HAS_QUIZ_MESSAGE)
    if question.document_id is None:
        raise HTTPException(status_code=409, detail=NO_DOCUMENT_MESSAGE)

    document = get_owned_document(db, user_id, question.document_id)
    scope = resolve_scope(db, user_id, retry_input, document)
    check_credit(db, user_id, model)

    stored_context = question.reader_context or []
    passages = stored_passages.validate_python(stored_context)
    chat = NewChat(
        user_id=user_id,
        conversation_id=conversation_id,
        document_id=document.id,
        file_type=document.file_type,
        is_indexed=document.index_status == "ready",
        page=question.page,
        model=model,
        provider=ai.provider_for(model),
        retrieval=ai.retrieval,
        question=question.content,
        context=describe_context(passages, document),
        stored_context=stored_context,
        history=load_history(db, conversation_id, before=question),
        scope=scope,
        replaced_reply_id=reply.id if reply else None,
    )
    db.commit()
    return chat


def load_newest_turn(db: Session, conversation_id: UUID, question_id: UUID) -> tuple[Message, Message | None]:
    query = select(Message).where(Message.id == question_id, Message.conversation_id == conversation_id)
    question = db.scalar(query)
    if question is None or question.role != "user":
        raise HTTPException(status_code=404, detail="Message not found.")

    later_query = select(Message).where(
        Message.conversation_id == conversation_id, Message.created_at > question.created_at
    )
    later_messages = db.scalars(later_query).all()
    if not later_messages:
        return question, None
    if len(later_messages) > 1 or later_messages[0].role != "assistant":
        raise HTTPException(status_code=409, detail=NOT_NEWEST_MESSAGE)
    return question, later_messages[0]
