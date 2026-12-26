from app.core.models import Document, Quiz, QuizQuestion
from app.features.quizzes.citations import cite
from app.features.quizzes.schemas import (
    IncorrectClaimOut,
    KeyPointOut,
    OptionOut,
    Pages,
    QuizOut,
    QuizQuestionOut,
    QuizResultOut,
)
from app.features.quizzes.summary import summarize

NOT_ENOUGH_FOR_QUIZ = "I don't have enough info to make a quiz."
NOT_ENOUGH_FOR_QUESTION = "I don't have enough info for another question."


def to_quiz_out(quiz: Quiz, document: Document, questions: list[QuizQuestion]) -> QuizOut:
    pages = None
    if quiz.start_page is not None:
        pages = Pages(start=quiz.start_page, end=quiz.end_page)
    return QuizOut(
        id=quiz.id,
        conversation_id=quiz.conversation_id,
        message_id=quiz.message_id,
        document_id=quiz.document_id,
        document_name=document.display_name,
        file_type=document.file_type,
        pages=pages,
        topic=quiz.topic,
        created_at=quiz.created_at,
        exhausted_at=quiz.exhausted_at,
        questions=[to_question_out(question, document) for question in questions],
        summary=summarize(questions, document),
        notice=describe_exhaustion(quiz, questions),
    )


def describe_exhaustion(quiz: Quiz, questions: list[QuizQuestion]) -> str | None:
    if quiz.exhausted_at is None:
        return None
    if not questions and quiz.topic is not None:
        return f"I couldn't find enough about {quiz.topic} to make a quiz."
    if not questions:
        return NOT_ENOUGH_FOR_QUIZ
    return NOT_ENOUGH_FOR_QUESTION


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
        result=build_result(question, document),
    )


def build_result(question: QuizQuestion, document: Document) -> QuizResultOut | None:
    if question.status not in ("answered", "unknown"):
        return None
    answer_key = question.answer_key
    if question.kind == "multiple_choice":
        return QuizResultOut(
            correct_option_id=answer_key["correct_option_id"],
            explanation=answer_key["explanation"],
            citation=cite(question, document, answer_key["source_id"]),
            key_points=[],
            incorrect_claims=[],
        )
    return QuizResultOut(
        correct_option_id=None,
        explanation=None,
        citation=None,
        key_points=build_key_points(question, document),
        incorrect_claims=build_incorrect_claims(question, document),
    )


def build_key_points(question: QuizQuestion, document: Document) -> list[KeyPointOut]:
    marks = {}
    if question.feedback is not None:
        marks = {mark["key_point_id"]: mark for mark in question.feedback["marks"]}
    key_points = []
    for key_point in question.answer_key["key_points"]:
        mark = marks.get(key_point["id"], {})
        key_points.append(
            KeyPointOut(
                id=key_point["id"],
                text=key_point["text"],
                mark=mark.get("mark"),
                answer_phrase=mark.get("answer_phrase"),
                note=mark.get("note"),
                citation=cite(question, document, key_point["source_id"]),
            )
        )
    return key_points


def build_incorrect_claims(question: QuizQuestion, document: Document) -> list[IncorrectClaimOut]:
    if question.feedback is None:
        return []
    claims = []
    for claim in question.feedback["incorrect_claims"]:
        citation = cite(question, document, claim["source_id"])
        claims.append(IncorrectClaimOut(claim=claim["claim"], correction=claim["correction"], citation=citation))
    return claims
