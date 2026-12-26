from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import queue, storage
from app.core.config import settings
from app.core.file_types import FileType, file_type_for_title
from app.core.index_status import can_reindex, queue_for_indexing
from app.core.models import Course, Document, DocumentSection
from app.features.documents.file_check import UNSUPPORTED_FILE_MESSAGE, InvalidFile, check_file
from app.features.documents.schemas import (
    RenameRequest,
    SectionOut,
    UploadRequest,
    UploadResponse,
)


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

    if upload.course_id is not None:
        check_owned_course(db, user_id, upload.course_id)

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
        course_id=upload.course_id,
    )
    db.add(document)
    db.commit()

    return UploadResponse(document_id=document_id, upload_url=upload_url, headers=storage.UPLOAD_HEADERS)


def check_owned_course(db: Session, user_id: UUID, course_id: UUID) -> None:
    course = db.get(Course, course_id)
    if course is None or course.user_id != user_id:
        raise HTTPException(status_code=404, detail="Course not found.")


def file_type_from_title(title: str) -> FileType:
    is_old_powerpoint = title.lower().endswith(".ppt")
    if is_old_powerpoint:
        raise HTTPException(status_code=422, detail="Save it as .pptx and upload again.")
    file_type = file_type_for_title(title)
    if file_type is None:
        raise HTTPException(status_code=422, detail=UNSUPPORTED_FILE_MESSAGE)
    return file_type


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
    queue_for_indexing(document)
    db.commit()
    queue.send_index_job(document.id)
    return document


def get_content_url(db: Session, user_id: UUID, document_id: UUID) -> str:
    document = get_available_document(db, user_id, document_id)
    return storage.sign_download_url(document.storage_key)


def retry_indexing(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = get_available_document(db, user_id, document_id)
    if not can_reindex(db, document):
        raise HTTPException(status_code=409, detail="This document is still being indexed. Try again in a few minutes.")

    queue_for_indexing(document)
    db.commit()
    queue.send_index_job(document.id)
    return document


def rename_document(db: Session, user_id: UUID, document_id: UUID, rename: RenameRequest) -> Document:
    document = get_owned_document(db, user_id, document_id)
    document.display_name = rename.display_name
    db.commit()
    return document


def delete_document(db: Session, user_id: UUID, document_id: UUID) -> None:
    document = get_owned_document(db, user_id, document_id)
    storage.delete_file(document.storage_key)
    if document.cover_key is not None:
        storage.delete_file(document.cover_key)

    db.delete(document)
    db.commit()


def list_sections(db: Session, user_id: UUID, document_id: UUID) -> list[SectionOut]:
    get_owned_document(db, user_id, document_id)
    query = select(DocumentSection).where(DocumentSection.document_id == document_id).order_by(DocumentSection.position)
    nodes = {}
    roots = []
    for section in db.scalars(query):
        node = SectionOut(
            id=section.id,
            title=section.title,
            level=section.level,
            start_page=section.start_page,
            end_page=section.end_page,
        )
        nodes[section.id] = node
        if section.parent_id is None:
            roots.append(node)
        else:
            nodes[section.parent_id].children.append(node)
    return roots
