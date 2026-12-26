from dataclasses import dataclass
from itertools import pairwise
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatProvider
from app.core.ai.chat.models import ChatModel
from app.core.file_types import FileType
from app.core.models import Conversation, Document, Message
from app.core.search.retrieval import RetrievalModels
from app.features.chat.prompt import HistoryTurn
from app.features.chat.schemas import ReaderPassage
from app.features.chat.scope import SearchScope


@dataclass(frozen=True)
class NewChat:
    user_id: UUID
    conversation_id: UUID
    document_id: UUID
    file_type: FileType
    is_indexed: bool
    page: int | None
    model: ChatModel
    provider: ChatProvider
    retrieval: RetrievalModels
    question: str
    context: list[dict]
    stored_context: list[dict]
    history: list[HistoryTurn]
    scope: SearchScope
    replaced_reply_id: UUID | None = None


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


def load_history(db: Session, conversation_id: UUID, before: Message | None = None) -> list[HistoryTurn]:
    query = (
        select(Message).where(Message.conversation_id == conversation_id).order_by(Message.created_at.desc()).limit(40)
    )
    if before is not None:
        query = query.where(Message.created_at < before.created_at)
    messages = list(reversed(db.scalars(query).all()))

    turns = []
    for question, answer in pairwise(messages):
        is_question = question.role == "user"
        is_good_answer = answer.role == "assistant" and answer.status == "completed"
        if is_question and is_good_answer:
            turns.append(HistoryTurn(question=question.content, answer=answer.content))
    return turns
