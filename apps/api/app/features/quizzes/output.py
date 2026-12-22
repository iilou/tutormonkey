from app.core.models import Document, Quiz, QuizQuestion
from app.features.quizzes.schemas import OptionOut, Pages, QuizOut, QuizQuestionOut
from app.features.quizzes.summary import summarize


def to_quiz_out(
    quiz: Quiz,
    document: Document,
    questions: list[QuizQuestion],
    notice: str | None = None,
) -> QuizOut:
    pages = None
    if quiz.start_page is not None:
        pages = Pages(start=quiz.start_page, end=quiz.end_page)
    summary = None
    if quiz.ended_at is not None:
        summary = summarize(questions, document)
    return QuizOut(
        id=quiz.id,
        conversation_id=quiz.conversation_id,
        document_id=quiz.document_id,
        document_name=document.display_name,
        file_type=document.file_type,
        pages=pages,
        created_at=quiz.created_at,
        ended_at=quiz.ended_at,
        questions=[to_question_out(question, document) for question in questions],
        summary=summary,
        notice=notice,
    )


def to_question_out(question: QuizQuestion, document: Document) -> QuizQuestionOut:
    options = [OptionOut(**option) for option in question.answer_key.get("options", [])]
    return QuizQuestionOut(
        id=question.id,
        position=question.position,
        kind=question.kind,
        question=question.question,
        options=options,
        status=question.status,
        answer=question.answer,
        verdict=question.verdict,
        result=None,
    )
