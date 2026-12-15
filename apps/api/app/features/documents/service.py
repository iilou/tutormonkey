from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import storage
from app.core.config import settings
from app.core.models import Course, CourseDocument, Document
from app.features.documents.file_check import InvalidFile, check_file
from app.features.documents.schemas import (
    CurrentCourseRequest,
    PdfPosition,
    ReadingPosition,
    RenameRequest,
    SlidePosition,
    TextPosition,
    UploadRequest,
    UploadResponse,
)

FILE_TYPE_FOR_POSITION = {PdfPosition: "pdf", TextPosition: "text", SlidePosition: "slides"}


def list_documents(db: Session, user_id: UUID) -> list[Document]:
    query = select(Document).where(Document.user_id == user_id).order_by(Document.created_at.desc())
    return list(db.scalars(query))


def get_owned_document(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = db.get(Document, document_id)
    if document is None or document.user_id != user_id:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


def get_available_document(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = get_owned_document(db, user_id, document_id)
    if document.upload_status != "available":
        raise HTTPException(status_code=409, detail="This document hasn't finished uploading.")
    return document


def start_upload(db: Session, user_id: UUID, upload: UploadRequest) -> UploadResponse:
    if upload.file_size > settings.upload_max_bytes:
        limit_mb = settings.upload_max_bytes // (1024 * 1024)
        raise HTTPException(status_code=413, detail=f"Files can be at most {limit_mb} MB.")

    file_type = file_type_from_title(upload.title)
    document_id = uuid4()
    storage_key = f"documents/{user_id}/{document_id}"
    upload_url = storage.sign_upload_url(storage_key, upload.file_size)

    document = Document(
        id=document_id,
        user_id=user_id,
        title=upload.title,
        display_name=upload.title,
        file_type=file_type,
        file_size=upload.file_size,
        storage_key=storage_key,
        upload_status="pending",
    )
    db.add(document)
    db.commit()

    return UploadResponse(document_id=document_id, upload_url=upload_url, headers=storage.UPLOAD_HEADERS)


def file_type_from_title(title: str) -> str:
    lower_title = title.lower()
    if lower_title.endswith(".ppt"):
        raise HTTPException(status_code=422, detail="Save it as .pptx and upload again.")
    if lower_title.endswith(".pdf"):
        return "pdf"
    if lower_title.endswith(".pptx"):
        return "slides"
    return "text"


def complete_upload(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = get_owned_document(db, user_id, document_id)
    if document.upload_status == "available":
        return document
    if document.upload_status == "failed":
        raise HTTPException(status_code=409, detail="This upload failed. Upload the file again.")

    try:
        data = storage.read_file(document.storage_key, max_bytes=settings.upload_max_bytes)
    except storage.FileMissing:
        raise HTTPException(status_code=409, detail="The file hasn't finished uploading. Try again.") from None

    try:
        if len(data) != document.file_size:
            raise InvalidFile("The uploaded file doesn't match the file you selected.")
        file_type = check_file(data, document.title)
    except InvalidFile as error:
        document.upload_status = "failed"
        db.commit()
        raise HTTPException(status_code=422, detail=str(error)) from None

    document.file_type = file_type
    document.upload_status = "available"
    document.index_status = "queued"
    db.commit()
    return document


def get_content_url(db: Session, user_id: UUID, document_id: UUID) -> str:
    document = get_available_document(db, user_id, document_id)
    return storage.sign_download_url(document.storage_key)


def retry_indexing(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = get_available_document(db, user_id, document_id)
    can_reindex = document.index_status in ("ready", "failed")
    if not can_reindex:
        raise HTTPException(status_code=409, detail="Only ready or failed documents can be re-indexed.")

    document.index_status = "queued"
    document.index_error = None
    db.commit()
    return document


def rename_document(db: Session, user_id: UUID, document_id: UUID, rename: RenameRequest) -> Document:
    document = get_owned_document(db, user_id, document_id)
    document.display_name = rename.display_name
    db.commit()
    return document


def save_reading_position(db: Session, user_id: UUID, document_id: UUID, position: ReadingPosition) -> None:
    document = get_available_document(db, user_id, document_id)

    is_matching_position = FILE_TYPE_FOR_POSITION[type(position)] == document.file_type
    if not is_matching_position:
        raise HTTPException(status_code=422, detail="The reading position doesn't match the document type.")
    if isinstance(position, TextPosition) and position.offset > document.file_size:
        raise HTTPException(status_code=422, detail="The reading position is past the end of the file.")

    document.reading_position = position.model_dump()
    db.commit()


def set_current_course(db: Session, user_id: UUID, document_id: UUID, request: CurrentCourseRequest) -> None:
    document = get_owned_document(db, user_id, document_id)
    if request.course_id is not None:
        check_course_contains(db, user_id, request.course_id, document.id)
    document.current_course_id = request.course_id
    db.commit()


def check_course_contains(db: Session, user_id: UUID, course_id: UUID, document_id: UUID) -> None:
    membership = db.scalar(
        select(CourseDocument)
        .join(Course, Course.id == CourseDocument.course_id)
        .where(Course.user_id == user_id)
        .where(CourseDocument.course_id == course_id)
        .where(CourseDocument.document_id == document_id)
    )
    if membership is None:
        raise HTTPException(status_code=404, detail="Course not found.")


def delete_document(db: Session, user_id: UUID, document_id: UUID) -> None:
    document = get_owned_document(db, user_id, document_id)
    storage.delete_file(document.storage_key)

    db.delete(document)
    db.commit()
