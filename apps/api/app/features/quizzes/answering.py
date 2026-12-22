from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException
from langfuse import observe
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.ai.chat.models import ChatModel
from app.core.models import QuizQuestion
from app.core.tracing import record_fallback
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.model_calls import ask_model
from app.features.quizzes.output import to_question_out
from app.features.quizzes.prompt import GRADER_PROMPT_VERSION, build_grader_request
from app.features.quizzes.questions import InvalidReply
from app.features.quizzes.replies import GraderReply
from app.features.quizzes.rows import (
    get_model,
    get_open_question,
    get_owned_document,
    get_running_quiz,
)
from app.features.quizzes.schemas import AnswerInput, QuizQuestionOut
from app.features.quizzes.tracing import describe_call, trace_quiz
from app.features.quizzes.verdict import build_feedback, check_option, decide_verdict

GRADING_TRIES = 2


def answer_question(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    quiz_id: UUID,
    question_id: UUID,
    data: AnswerInput,
) -> QuizQuestionOut:
    quiz = get_running_quiz(db, user_id, quiz_id)
    question = get_open_question(db, quiz_id, question_id)
    document_id = quiz.document_id

    if data.answer is None:
        changes = {"status": "unknown", "verdict": "incorrect"}
    elif question.kind == "multiple_choice":
        verdict = check_choice(question.answer_key, data.answer)
        changes = {"status": "answered", "answer": data.answer, "verdict": verdict}
    else:
        model = get_model(data.model)
        with trace_quiz("quiz-grade", user_id, quiz.conversation_id):
            feedback = grade_answer(db, ai, user_id, model, question, data.answer)
        changes = {
            "status": "answered",
            "answer": data.answer,
            "verdict": decide_verdict(feedback),
            "feedback": feedback,
            "grading_model": model.id,
            "grading_prompt_version": GRADER_PROMPT_VERSION,
        }
    close_question(db, question_id, changes)
    document = get_owned_document(db, user_id, document_id)
    return to_question_out(question, document)


def skip_question(db: Session, user_id: UUID, quiz_id: UUID, question_id: UUID) -> None:
    get_running_quiz(db, user_id, quiz_id)
    get_open_question(db, quiz_id, question_id)
    close_question(db, question_id, {"status": "skipped"})


def close_question(db: Session, question_id: UUID, changes: dict) -> None:
    query = (
        update(QuizQuestion)
        .where(QuizQuestion.id == question_id, QuizQuestion.status == "open")
        .values(closed_at=datetime.now(UTC), **changes)
    )
    was_open = db.execute(query).rowcount == 1
    db.commit()
    if was_open:
        return
    still_exists = db.scalar(select(QuizQuestion.id).where(QuizQuestion.id == question_id)) is not None
    if not still_exists:
        raise HTTPException(status_code=404, detail="Question not found.")
    raise HTTPException(status_code=409, detail="This question is already closed.")


def check_choice(answer_key: dict, option_id: str) -> str:
    option_ids = [option["id"] for option in answer_key["options"]]
    if option_id not in option_ids:
        raise HTTPException(status_code=422, detail="Choose one of the options.")
    return check_option(answer_key, option_id)


@observe(name="quiz-grade", capture_input=False, capture_output=False)
def grade_answer(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    model: ChatModel,
    question: QuizQuestion,
    answer: str,
) -> dict:
    quiz_id, question_id = question.quiz_id, question.id
    answer_key = question.answer_key
    source_ids = {passage["source_id"] for passage in question.passages}
    request = build_grader_request(
        model,
        question.question,
        answer_key["key_points"],
        question.passages,
        answer,
    )
    for _ in range(GRADING_TRIES):
        reply = ask_model(db, ai, user_id, request, GraderReply)
        if reply is None:
            continue
        try:
            feedback, was_quote_dropped = build_feedback(reply, answer_key, source_ids, answer)
        except InvalidReply as error:
            record_fallback("quiz-grade", str(error))
            continue
        if was_quote_dropped:
            record_fallback("quiz-grade", "A quoted phrase wasn't in the answer.")
        describe_call(quiz_id, question_id, kind="short_answer", verdict=decide_verdict(feedback))
        return feedback
    raise HTTPException(status_code=503, detail="Your answer couldn't be checked. Try again.")
