from collections import Counter

from app.core.models import Document, QuizQuestion
from app.features.quizzes.citations import cite
from app.features.quizzes.schemas import MissedOut, QuizSummaryOut


def summarize(questions: list[QuizQuestion], document: Document) -> QuizSummaryOut:
    counts = Counter(question.verdict for question in questions)
    missed = []
    for question in questions:
        for text, source_id in find_missed(question):
            missed.append(MissedOut(text=text, citation=cite(question, document, source_id)))
    return QuizSummaryOut(
        correct=counts["correct"],
        partial=counts["partial"],
        incorrect=counts["incorrect"],
        missed=missed,
    )


def find_missed(question: QuizQuestion) -> list[tuple[str, str]]:
    if question.verdict is None or question.verdict == "correct":
        return []
    answer_key = question.answer_key
    if question.kind == "multiple_choice":
        texts = {option["id"]: option["text"] for option in answer_key["options"]}
        return [(texts[answer_key["correct_option_id"]], answer_key["source_id"])]

    feedback = question.feedback or {"marks": [], "incorrect_claims": []}
    full_ids = {mark["key_point_id"] for mark in feedback["marks"] if mark["mark"] == "full"}
    missed = []
    for key_point in answer_key["key_points"]:
        if key_point["id"] not in full_ids:
            missed.append((key_point["text"], key_point["source_id"]))
    for claim in feedback["incorrect_claims"]:
        missed.append((claim["correction"], claim["source_id"]))
    return missed
