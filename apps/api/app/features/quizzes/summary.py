from collections import Counter

from app.core.models import Document, QuizQuestion
from app.features.quizzes.schemas import QuizSummaryOut


def summarize(questions: list[QuizQuestion], document: Document) -> QuizSummaryOut:
    counts = Counter(question.verdict for question in questions)
    return QuizSummaryOut(
        correct=counts["correct"],
        partial=counts["partial"],
        incorrect=counts["incorrect"],
        missed=[],
    )
