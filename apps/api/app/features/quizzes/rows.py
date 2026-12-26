from collections import defaultdict
from dataclasses import asdict
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.models import Conversation, Document, Message, Quiz, QuizQuestion
from app.features.quizzes.passages import PageRange
from app.features.quizzes.writing import WritingResult


def get_model(model_id: str) -> ChatModel:
    model = find_available_chat_model(model_id)
    if model is None:
        raise HTTPException(status_code=422, detail="Choose an available model.")
    return model


def get_owned_document(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = db.scalar(select(Document).where(Document.id == document_id, Document.user_id == user_id))
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


def get_owned_conversation(db: Session, user_id: UUID, conversation_id: UUID) -> Conversation:
    query = select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == user_id)
    conversation = db.scalar(query)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return conversation


def get_quiz_message(db: Session, user_id: UUID, message_id: UUID, lock: bool = False) -> Message:
    query = (
        select(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(Message.id == message_id, Conversation.user_id == user_id, Message.quiz_request.is_not(None))
    )
    if lock:
        query = query.with_for_update(key_share=True, of=Message).execution_options(populate_existing=True)
    message = db.scalar(query)
    if message is None:
        raise HTTPException(status_code=404, detail="Message not found.")
    return message


def find_message_quiz(db: Session, message_id: UUID) -> Quiz | None:
    return db.scalar(select(Quiz).where(Quiz.message_id == message_id))


def get_owned_quiz(
    db: Session,
    user_id: UUID,
    quiz_id: UUID,
    lock: bool = False,
) -> Quiz:
    query = select(Quiz).where(Quiz.id == quiz_id, Quiz.user_id == user_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    quiz = db.scalar(query)
    if quiz is None:
        raise HTTPException(status_code=404, detail="Quiz not found.")
    return quiz


def get_unfinished_quiz(db: Session, user_id: UUID, quiz_id: UUID, lock: bool = False) -> Quiz:
    quiz = get_owned_quiz(db, user_id, quiz_id, lock)
    if quiz.exhausted_at is not None:
        raise HTTPException(status_code=409, detail="This quiz has no more questions.")
    return quiz


def get_open_question(db: Session, quiz_id: UUID, question_id: UUID) -> QuizQuestion:
    query = select(QuizQuestion).where(QuizQuestion.id == question_id, QuizQuestion.quiz_id == quiz_id)
    question = db.scalar(query)
    if question is None:
        raise HTTPException(status_code=404, detail="Question not found.")
    if question.status != "open":
        raise HTTPException(status_code=409, detail="This question is already closed.")
    return question


def get_page_range(quiz: Quiz) -> PageRange | None:
    if quiz.start_page is None or quiz.end_page is None:
        return None
    return PageRange(quiz.start_page, quiz.end_page)


def load_questions(db: Session, quiz_id: UUID) -> list[QuizQuestion]:
    query = select(QuizQuestion).where(QuizQuestion.quiz_id == quiz_id).order_by(QuizQuestion.position)
    return list(db.scalars(query))


def load_conversation_questions(db: Session, conversation_id: UUID) -> dict[UUID, list[QuizQuestion]]:
    query = select(QuizQuestion).where(QuizQuestion.conversation_id == conversation_id).order_by(QuizQuestion.position)
    questions_by_quiz: dict[UUID, list[QuizQuestion]] = defaultdict(list)
    for question in db.scalars(query):
        questions_by_quiz[question.quiz_id].append(question)
    return questions_by_quiz


def has_open_question(questions: list[QuizQuestion]) -> bool:
    return any(question.status == "open" for question in questions)


def add_question(
    db: Session,
    quiz: Quiz,
    question_id: UUID,
    position: int,
    model: ChatModel,
    result: WritingResult,
) -> QuizQuestion:
    question = QuizQuestion(
        id=question_id,
        quiz_id=quiz.id,
        user_id=quiz.user_id,
        conversation_id=quiz.conversation_id,
        document_id=quiz.document_id,
        position=position,
        kind=result.draft.kind,
        question=result.draft.question,
        answer_key=result.draft.answer_key,
        passages=[asdict(passage) for passage in result.passages],
        model=model.id,
        prompt_version=result.prompt_version,
        status="open",
    )
    db.add(question)
    return question
