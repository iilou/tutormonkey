from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.chat_usage import AiRequest
from app.models.conversation import Conversation, Message
from app.models.document import Document
from app.repositories.document_repository import DocumentRepository, available_to


class ConversationRepository:
    def __init__(self, session: Session) -> None:
        self.session = session

    def list_owned(self, user_id: UUID, document_id: UUID) -> list[Conversation] | None:
        statement = (
            select(Conversation)
            .select_from(Document)
            .outerjoin(Conversation, Conversation.document_id == Document.id)
            .where(Document.id == document_id, available_to(user_id))
            .order_by(Conversation.updated_at.desc(), Conversation.id.desc())
        )
        rows = self.session.scalars(statement).all()
        return [row for row in rows if row is not None] if rows else None

    def list_owned_messages(self, user_id: UUID, conversation_id: UUID) -> list[tuple[Message, str | None]] | None:
        statement = (
            select(Message, func.coalesce(AiRequest.actual_model, AiRequest.model))
            .select_from(Conversation)
            .join(Document, Document.id == Conversation.document_id)
            .outerjoin(Message, Message.conversation_id == Conversation.id)
            .outerjoin(AiRequest, AiRequest.message_id == Message.id)
            .where(Conversation.id == conversation_id, available_to(user_id))
            .order_by(Message.sequence_number)
        )
        rows = self.session.execute(statement).all()
        return [(message, model) for message, model in rows if message is not None] if rows else None

    def lock_owned_document(self, user_id: UUID, document_id: UUID) -> bool:
        return DocumentRepository(self.session).lock_available(user_id, document_id) is not None

    def find_owned_for_write(self, user_id: UUID, conversation_id: UUID) -> Conversation | None:
        # Lock the parent first, in the same order as document deletion and its cascades.
        parent_id = select(Conversation.document_id).where(
            Conversation.id == conversation_id,
        ).scalar_subquery()
        document_id = self.session.scalar(
            select(Document.id)
            .where(Document.id == parent_id, available_to(user_id))
            .with_for_update()
        )
        if document_id is None:
            return None
        return self.session.scalar(select(Conversation).where(
            Conversation.id == conversation_id, Conversation.document_id == document_id,
        ))

    def add(self, conversation: Conversation) -> None:
        self.session.add(conversation)

    def delete(self, conversation: Conversation) -> None:
        self.session.delete(conversation)

    def recent_messages(self, conversation_id: UUID, limit: int) -> list[Message]:
        # The caller holds the owned document lock for this conversation.
        return list(self.session.scalars(
            select(Message).where(Message.conversation_id == conversation_id)
            .order_by(Message.sequence_number.desc()).limit(limit)
        ))

    def append_turn(self, question: Message, answer: Message) -> None:
        self.session.add(question)
        self.session.flush()
        self.session.add(answer)
        self.session.flush()

    def request_message(self, message_id: UUID | None) -> Message | None:
        return self.session.get(Message, message_id) if message_id is not None else None
