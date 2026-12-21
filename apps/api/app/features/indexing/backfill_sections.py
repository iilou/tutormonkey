import logging
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import open_session
from app.core.index_status import READY
from app.core.models import Document
from app.features.indexing.sections import replace_sections
from app.features.indexing.service import read_document_file

logger = logging.getLogger("indexing")


def backfill_sections(db: Session) -> dict[str, int]:
    query = select(Document.id).where(
        Document.file_type == "pdf",
        Document.index_status == READY,
        Document.toc_status.is_(None),
    )
    document_ids = list(db.scalars(query))

    counts = Counter()
    for document_id in document_ids:
        document = db.get(Document, document_id)
        try:
            data = read_document_file(document)
        except Exception:
            logger.exception("Reading document %s for the sections backfill failed.", document_id)
            continue
        replace_sections(db, document, data)
        db.commit()
        counts[document.toc_status] += 1
    return dict(counts)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    with open_session() as session:
        print(backfill_sections(session))
