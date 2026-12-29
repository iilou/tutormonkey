from itertools import takewhile
from uuid import UUID

from langfuse import get_client, observe
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Citation, Conversation, Document, Message
from app.core.schemas import CitationOut, QuizRequest
from app.features.chat.conversation import NewChat
from app.features.chat.prompt import find_cited_sources


class ChatDeleted(Exception):
    pass


@observe(name="save-reply", capture_input=False, capture_output=False)
def save_reply(
    db: Session,
    chat: NewChat,
    content: str,
    status: str,
    prompt_version: str | None,
    sources: list[CitationOut],
    quiz_request: QuizRequest | None = None,
) -> tuple[Message, list[CitationOut]]:
    get_client().update_current_span(output={"status": status})
    lock_chat(db, chat)
    replaced = find_replaced_replies(db, chat)
    kept_reply = find_reply_to_keep(replaced, status)
    if kept_reply is not None:
        db.commit()
        return kept_reply, []

    cited = find_cited_sources(content, sources)
    existing_ids = lock_documents(db, [chat.document_id, *(source.document_id for source in cited)])
    cited = [source if source.document_id in existing_ids else forget_document(source) for source in cited]

    for old_reply in replaced:
        db.delete(old_reply)
    reply = Message(
        conversation_id=chat.conversation_id,
        role="assistant",
        content=content,
        status=status,
        model=chat.model.id,
        prompt_version=prompt_version,
        scope=chat.scope.name,
        reader_context=chat.stored_context,
        document_id=chat.document_id if chat.document_id in existing_ids else None,
        page=chat.page,
        quiz_request=quiz_request.model_dump() if quiz_request else None,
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
    db.commit()
    return reply, cited


def lock_chat(db: Session, chat: NewChat) -> None:
    query = select(Conversation.id).where(Conversation.id == chat.conversation_id, Conversation.user_id == chat.user_id)
    if db.scalar(query.with_for_update()) is None:
        raise ChatDeleted()


def find_replaced_replies(db: Session, chat: NewChat) -> list[Message]:
    if chat.retried_question_id is None:
        return []
    asked_at = select(Message.created_at).where(Message.id == chat.retried_question_id).scalar_subquery()
    query = (
        select(Message)
        .where(Message.conversation_id == chat.conversation_id, Message.created_at > asked_at)
        .order_by(Message.created_at)
    )
    return list(takewhile(lambda message: message.role == "assistant", db.scalars(query)))


def find_reply_to_keep(replaced: list[Message], status: str) -> Message | None:
    for reply in replaced:
        has_quiz = reply.quiz_request is not None
        is_better = status != "completed" and bool(reply.content.strip())
        if has_quiz or is_better:
            return reply
    return None


def lock_documents(db: Session, document_ids: list[UUID | None]) -> set[UUID]:
    query = select(Document.id).where(Document.id.in_(set(document_ids))).order_by(Document.id)
    return set(db.scalars(query.with_for_update(read=True, key_share=True)))


def forget_document(source: CitationOut) -> CitationOut:
    return source.model_copy(update={"document_id": None, "display_name": None, "available": False})
