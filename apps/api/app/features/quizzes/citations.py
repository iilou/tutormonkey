from app.core.models import Document, QuizQuestion
from app.core.schemas import CitationOut


def cite(question: QuizQuestion, document: Document, source_id: str) -> CitationOut:
    passage = next(passage for passage in question.passages if passage["source_id"] == source_id)
    return CitationOut(
        source_id=source_id,
        document_id=document.id,
        display_name=document.display_name,
        location=passage["location"],
    )
