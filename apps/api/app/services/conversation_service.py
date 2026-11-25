from uuid import UUID

from app.models.conversation import Conversation
from app.repositories.conversation_repository import ConversationRepository
from app.schemas.conversation import ConversationResponse, MessageResponse
from app.services.document_service import DocumentNotFound


class ConversationNotFound(Exception):
    pass


class ConversationService:
    def __init__(self, repository: ConversationRepository) -> None:
        self.repository = repository

    def list_conversations(self, user_id: UUID, document_id: UUID) -> list[ConversationResponse]:
        conversations = self.repository.list_owned(user_id, document_id)
        if conversations is None:
            raise DocumentNotFound()
        return [ConversationResponse.model_validate(row) for row in conversations]

    def create_conversation(
        self, user_id: UUID, document_id: UUID, title: str,
    ) -> ConversationResponse:
        if not self.repository.lock_owned_document(user_id, document_id):
            raise DocumentNotFound()
        conversation = Conversation(document_id=document_id, title=title)
        self.repository.add(conversation)
        return self._save(conversation)

    def list_messages(self, user_id: UUID, conversation_id: UUID) -> list[MessageResponse]:
        messages = self.repository.list_owned_messages(user_id, conversation_id)
        if messages is None:
            raise ConversationNotFound()
        return [MessageResponse.model_validate(row).model_copy(update={"model": model}) for row, model in messages]

    def rename_conversation(
        self, user_id: UUID, conversation_id: UUID, title: str,
    ) -> ConversationResponse:
        conversation = self._owned_for_write(user_id, conversation_id)
        conversation.title = title
        return self._save(conversation)

    def delete_conversation(self, user_id: UUID, conversation_id: UUID) -> None:
        self.repository.delete(self._owned_for_write(user_id, conversation_id))
        self.repository.session.commit()

    def _owned_for_write(self, user_id: UUID, conversation_id: UUID) -> Conversation:
        conversation = self.repository.find_owned_for_write(user_id, conversation_id)
        if conversation is None:
            raise ConversationNotFound()
        return conversation

    def _save(self, conversation: Conversation) -> ConversationResponse:
        self.repository.session.flush()
        result = ConversationResponse.model_validate(conversation)
        self.repository.session.commit()
        return result
