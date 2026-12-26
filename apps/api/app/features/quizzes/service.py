from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import HTTPException
from langfuse import observe
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Document, Quiz
from app.core.schemas import QuizRequest
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.output import to_quiz_out
from app.features.quizzes.prompt import EarlierQuestion
from app.features.quizzes.rows import (
    add_question,
    find_message_quiz,
    get_model,
    get_owned_conversation,
    get_owned_document,
    get_page_range,
    get_quiz_message,
    get_unfinished_quiz,
    has_open_question,
    load_conversation_questions,
    load_questions,
)
from app.features.quizzes.schemas import QuizOut
from app.features.quizzes.scope import resolve_pages
from app.features.quizzes.topics import find_topic_chunks
from app.features.quizzes.tracing import describe_writing, trace_quiz
from app.features.quizzes.writing import WritingTask, write_question


@observe(name="quiz-question", capture_input=False, capture_output=False)
def create_quiz(db: Session, ai: QuizAi, user_id: UUID, message_id: UUID, model_id: str) -> QuizOut:
    message = get_quiz_message(db, user_id, message_id)
    existing = find_message_quiz(db, message_id)
    if existing is not None:
        return describe_quiz(db, existing)

    model = get_model(model_id)
    document_id, conversation_id = message.document_id, message.conversation_id
    request = QuizRequest.model_validate(message.quiz_request)
    document = get_owned_document(db, user_id, document_id)
    if document.index_status != "ready":
        raise HTTPException(status_code=409, detail="This document isn't indexed yet.")
    pages = resolve_pages(db, document, request)

    quiz_id, question_id = uuid4(), uuid4()
    with trace_quiz("quiz-question", user_id, conversation_id):
        matches = None
        if request.topic is not None:
            matches = find_topic_chunks(db, ai, user_id, document_id, pages, request.topic)
        task = WritingTask(document_id, pages, request.topic, matches, request.prompt, used=frozenset(), earlier=[])
        result = write_question(db, ai, user_id, model, task)
        describe_writing(quiz_id, question_id, task, result)

    get_owned_document(db, user_id, document_id)
    get_quiz_message(db, user_id, message_id, lock=True)
    existing = find_message_quiz(db, message_id)
    if existing is not None:
        return describe_quiz(db, existing)
    quiz = Quiz(
        id=quiz_id,
        user_id=user_id,
        conversation_id=conversation_id,
        document_id=document_id,
        message_id=message_id,
        prompt=request.prompt,
        topic=request.topic,
        topic_chunk_indexes=matches,
        start_page=pages.start if pages else None,
        end_page=pages.end if pages else None,
        used_chunk_indexes=sorted(result.used),
    )
    db.add(quiz)
    db.flush()
    if result.draft is None:
        quiz.exhausted_at = datetime.now(UTC)
    else:
        add_question(db, quiz, question_id, 0, model, result)
    db.commit()
    return describe_quiz(db, quiz)


@observe(name="quiz-question", capture_input=False, capture_output=False)
def next_question(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    quiz_id: UUID,
    model_id: str,
) -> QuizOut:
    quiz = get_unfinished_quiz(db, user_id, quiz_id)
    questions = load_questions(db, quiz_id)
    if has_open_question(questions):
        return describe_quiz(db, quiz)

    model = get_model(model_id)
    earlier = [EarlierQuestion(question.kind, question.question) for question in questions]
    task = WritingTask(
        quiz.document_id,
        get_page_range(quiz),
        quiz.topic,
        quiz.topic_chunk_indexes,
        quiz.prompt,
        frozenset(quiz.used_chunk_indexes),
        earlier,
    )
    question_id = uuid4()
    with trace_quiz("quiz-question", user_id, quiz.conversation_id):
        result = write_question(db, ai, user_id, model, task)
        describe_writing(quiz_id, question_id, task, result)

    quiz = get_unfinished_quiz(db, user_id, quiz_id, lock=True)
    questions = load_questions(db, quiz_id)
    if has_open_question(questions):
        return describe_quiz(db, quiz)
    quiz.used_chunk_indexes = sorted({*quiz.used_chunk_indexes, *result.used})
    if result.draft is None:
        quiz.exhausted_at = datetime.now(UTC)
    else:
        add_question(db, quiz, question_id, len(questions), model, result)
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


def describe_quiz(db: Session, quiz: Quiz) -> QuizOut:
    document = get_owned_document(db, quiz.user_id, quiz.document_id)
    return to_quiz_out(quiz, document, load_questions(db, quiz.id))
