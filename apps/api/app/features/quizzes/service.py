from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import HTTPException
from langfuse import observe
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.ai.chat.models import ChatModel, find_available_chat_model
from app.core.models import Conversation, Document, Quiz
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.output import to_quiz_out
from app.features.quizzes.passages import PageRange
from app.features.quizzes.prompt import EarlierQuestion
from app.features.quizzes.rows import (
    add_question,
    end_active_quiz,
    find_active_quiz_id,
    get_owned_conversation,
    get_owned_document,
    get_owned_quiz,
    get_page_range,
    get_running_quiz,
    has_open_question,
    load_conversation_questions,
    load_questions,
)
from app.features.quizzes.schemas import QuizInput, QuizOut
from app.features.quizzes.scope import check_pages, find_last_page, resolve_pages
from app.features.quizzes.tracing import describe_writing, trace_quiz
from app.features.quizzes.writing import WritingTask, write_question

NOT_ENOUGH_FOR_QUIZ = "I don't have enough info to make a quiz."
NOT_ENOUGH_FOR_QUESTION = "I don't have enough info for another question."
MAX_TITLE_CHARACTERS = 255


@observe(name="quiz-question", capture_input=False, capture_output=False)
def start_quiz(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    document_id: UUID,
    data: QuizInput,
) -> QuizOut:
    document = get_owned_document(db, user_id, document_id)
    active_quiz_id = None
    if data.conversation_id is not None:
        get_owned_conversation(db, user_id, data.conversation_id)
        active_quiz_id = find_active_quiz_id(db, data.conversation_id)
    model = get_model(data.model)
    if document.index_status != "ready":
        raise HTTPException(status_code=409, detail="This document isn't indexed yet.")

    quiz_id, question_id = uuid4(), uuid4()
    conversation_id = data.conversation_id or uuid4()
    with trace_quiz("quiz-question", user_id, conversation_id):
        pages = find_pages(db, ai, user_id, model, document, data)
        task = WritingTask(document_id, pages, data.prompt, used=frozenset(), earlier=[])
        result = write_question(db, ai, user_id, model, task)
        describe_writing(quiz_id, question_id, pages, result)
    if result.draft is None:
        raise HTTPException(status_code=409, detail=NOT_ENOUGH_FOR_QUIZ)

    document = get_owned_document(db, user_id, document_id)
    if data.conversation_id is None:
        title = f"Quiz: {document.display_name}"[:MAX_TITLE_CHARACTERS]
        db.add(Conversation(id=conversation_id, user_id=user_id, title=title))
        db.flush()
    else:
        get_owned_conversation(db, user_id, conversation_id, lock=True)
        end_active_quiz(db, conversation_id, active_quiz_id)
    quiz = Quiz(
        id=quiz_id,
        user_id=user_id,
        conversation_id=conversation_id,
        document_id=document_id,
        prompt=data.prompt,
        start_page=pages.start if pages else None,
        end_page=pages.end if pages else None,
        used_chunk_indexes=sorted(result.used),
    )
    db.add(quiz)
    db.flush()
    question = add_question(db, quiz, question_id, 0, model, result)
    db.commit()
    return to_quiz_out(quiz, document, [question])


@observe(name="quiz-question", capture_input=False, capture_output=False)
def next_question(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    quiz_id: UUID,
    model_id: str,
) -> QuizOut:
    quiz = get_running_quiz(db, user_id, quiz_id)
    questions = load_questions(db, quiz_id)
    if has_open_question(questions):
        return describe_quiz(db, quiz)

    model = get_model(model_id)
    pages = get_page_range(quiz)
    earlier = [EarlierQuestion(question.kind, question.question) for question in questions]
    task = WritingTask(quiz.document_id, pages, quiz.prompt, frozenset(quiz.used_chunk_indexes), earlier)
    question_id = uuid4()
    with trace_quiz("quiz-question", user_id, quiz.conversation_id):
        result = write_question(db, ai, user_id, model, task)
        describe_writing(quiz_id, question_id, pages, result)

    quiz = get_running_quiz(db, user_id, quiz_id, lock=True)
    questions = load_questions(db, quiz_id)
    if has_open_question(questions):
        return describe_quiz(db, quiz)
    quiz.used_chunk_indexes = sorted({*quiz.used_chunk_indexes, *result.used})
    notice = None
    if result.draft is None:
        quiz.ended_at = datetime.now(UTC)
        notice = NOT_ENOUGH_FOR_QUESTION
    else:
        add_question(db, quiz, question_id, len(questions), model, result)
    db.commit()
    return describe_quiz(db, quiz, notice)


def end_quiz(db: Session, user_id: UUID, quiz_id: UUID) -> QuizOut:
    quiz = get_owned_quiz(db, user_id, quiz_id, lock=True)
    if quiz.ended_at is None:
        quiz.ended_at = datetime.now(UTC)
    db.commit()
    return describe_quiz(db, quiz)


def list_quizzes(db: Session, user_id: UUID, conversation_id: UUID) -> list[QuizOut]:
    get_owned_conversation(db, user_id, conversation_id)
    questions_by_quiz = load_conversation_questions(db, conversation_id)
    query = (
        select(Quiz, Document)
        .join(Document, Document.id == Quiz.document_id)
        .where(Quiz.conversation_id == conversation_id)
        .order_by(Quiz.created_at, Quiz.id)
    )
    return [to_quiz_out(quiz, document, questions_by_quiz[quiz.id]) for quiz, document in db.execute(query)]


def find_pages(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    model: ChatModel,
    document: Document,
    data: QuizInput,
) -> PageRange | None:
    if data.pages is None:
        return resolve_pages(db, ai, user_id, model, document, data.prompt)
    last_page = find_last_page(db, document.id)
    return check_pages(document.file_type, last_page, data.pages.start, data.pages.end)


def describe_quiz(db: Session, quiz: Quiz, notice: str | None = None) -> QuizOut:
    document = get_owned_document(db, quiz.user_id, quiz.document_id)
    return to_quiz_out(quiz, document, load_questions(db, quiz.id), notice)


def get_model(model_id: str) -> ChatModel:
    model = find_available_chat_model(model_id)
    if model is None:
        raise HTTPException(status_code=422, detail="Choose an available model.")
    return model
