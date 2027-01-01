import logging
import re
import time
from dataclasses import dataclass
from decimal import Decimal
from io import BytesIO
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

import pypdfium2 as pdfium
from pptx import Presentation
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core import storage
from app.core.ai.embeddings.base import Embedder, EmbeddingError
from app.core.file_types import FileType, file_type_for_title
from app.core.index_status import FAILED, READY
from app.core.models import Course, Document
from app.core.profiles import ensure_profile
from app.features.indexing.ai import IndexingAi
from app.features.indexing.claims import mark_failed
from app.features.indexing.processing import process_document
from evals.documents.build import OUTPUT_DIRECTORY
from evals.documents.plan import CHAPTERS, DECKS
from evals.shared.errors import EvalError
from evals.shared.limits import check_global_limit
from evals.shared.run_files import Record
from evals.shared.usage import read_usage

COURSE_NAME = "Concepts of Biology"
FILE_NAMES = sorted(source.file_name for source in (*CHAPTERS, *DECKS))
UNFINISHED_MESSAGE = "Indexing was interrupted."
CRASHED_MESSAGE = "Indexing failed unexpectedly."
CAP_ERROR = "Indexing reached the ${limit} cap, so no question was asked."
ADD_USER = text(
    'insert into neon_auth."user" (id, name, email, "emailVerified") '
    "values (:id, :name, :email, true) on conflict do nothing"
)

logger = logging.getLogger("evals")


class IndexedDocument(Record):
    file_name: str
    pages: int
    seconds: float | None = None
    cost_usd: Decimal = Decimal(0)
    error: str | None = None


@dataclass(frozen=True)
class Library:
    user_id: UUID
    documents: dict[str, Document]


def open_library(db: Session, parser: str, embedder: Embedder) -> Library:
    name, user_id = identify_user(parser, embedder.model_name)
    db.execute(ADD_USER, {"id": user_id, "name": name, "email": f"{name}@tutormonkey.test"})
    ensure_profile(db, user_id)

    course = db.scalar(select(Course).where(Course.user_id == user_id, Course.name == COURSE_NAME))
    if course is None:
        course = Course(user_id=user_id, name=COURSE_NAME)
        db.add(course)
        db.flush()

    documents = {
        document.title: document for document in db.scalars(select(Document).where(Document.user_id == user_id))
    }
    for file_name in FILE_NAMES:
        if file_name not in documents:
            documents[file_name] = add_document(db, course, file_name)
    db.commit()
    return Library(user_id, documents)


def identify_user(parser: str, embedding_model: str) -> tuple[str, UUID]:
    name = re.sub(r"[^a-z0-9]+", "-", f"eval-{parser}-{embedding_model}".lower())
    return name, uuid5(NAMESPACE_URL, name)


def add_document(db: Session, course: Course, file_name: str) -> Document:
    document_id = uuid4()
    document = Document(
        id=document_id,
        user_id=course.user_id,
        title=file_name,
        display_name=file_name,
        file_type=file_type_for_title(file_name),
        file_size=(OUTPUT_DIRECTORY / file_name).stat().st_size,
        storage_key=f"documents/{course.user_id}/{document_id}",
        upload_status="available",
        index_status=FAILED,
        index_error=UNFINISHED_MESSAGE,
        course_id=course.id,
    )
    db.add(document)
    return document


def index_library(
    db: Session, library: Library, ai: IndexingAi, max_usd: Decimal, reindex: bool
) -> list[IndexedDocument]:
    is_local = ai.embedder.usd_per_million_tokens == 0
    indexed = []
    for file_name in FILE_NAMES:
        if sum(document.cost_usd for document in indexed) >= max_usd:
            raise EvalError(CAP_ERROR.format(limit=max_usd))
        document = library.documents[file_name]
        data = (OUTPUT_DIRECTORY / file_name).read_bytes()
        pages = count_pages(data, document.file_type)
        if not reindex and is_unchanged(document, data):
            print(f"{file_name}: already indexed")
            indexed.append(IndexedDocument(file_name=file_name, pages=pages))
            continue

        check_global_limit(db, is_local)
        before = read_usage(db, library.user_id)
        seconds = index_file(db, document, data, ai)
        cost = (read_usage(db, library.user_id) - before).cost_usd
        error = document.index_error
        print(f"{file_name}: {error or f'indexed {pages} pages in {seconds:.1f} s'}")
        indexed.append(IndexedDocument(file_name=file_name, pages=pages, seconds=seconds, cost_usd=cost, error=error))
    return indexed


def is_unchanged(document: Document, data: bytes) -> bool:
    if document.index_status != READY:
        return False
    try:
        return storage.read_file(document.storage_key, max_bytes=len(data)) == data
    except storage.FileMissing:
        return False


def index_file(db: Session, document: Document, data: bytes, ai: IndexingAi) -> float:
    document.index_status = FAILED
    document.index_error = UNFINISHED_MESSAGE
    document.file_size = len(data)
    db.commit()
    storage.write_file(document.storage_key, data, "application/octet-stream")

    document_id = document.id
    started = time.perf_counter()
    try:
        process_document(db, document, ai)
    except EmbeddingError as error:
        raise EvalError(f"Indexing stopped: {error}") from None
    except Exception:
        logger.exception("Indexing %s failed.", document.title)
        mark_failed(db, document_id, CRASHED_MESSAGE)
    return round(time.perf_counter() - started, 2)


def count_pages(data: bytes, file_type: FileType) -> int:
    if file_type == "slides":
        return len(Presentation(BytesIO(data)).slides)
    return len(pdfium.PdfDocument(data))
