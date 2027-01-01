from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import queue, storage
from app.core.config import settings
from app.core.courses import delete_emptied_courses, find_emptied_courses, get_editable_course, lock_courses
from app.core.file_types import FileType, file_type_for_title
from app.core.index_status import queue_for_indexing
from app.core.models import Document
from app.core.small_model import SmallModelAi
from app.features.documents.file_check import UNSUPPORTED_FILE_MESSAGE, InvalidFile, check_file
from app.features.documents.new_course import add_titled_course, write_course_title
from app.features.documents.schemas import UploadRequest, UploadResponse
from app.features.documents.service import get_owned_document


def start_upload(db: Session, ai: SmallModelAi, user_id: UUID, upload: UploadRequest) -> UploadResponse:
    if upload.file_size > settings.upload_max_bytes:
        limit_mb = settings.upload_max_bytes // (1024 * 1024)
        raise HTTPException(status_code=413, detail=f"Files can be at most {limit_mb} MB.")

    file_type = file_type_from_title(upload.title)
    document_id = uuid4()
    storage_key = f"documents/{user_id}/{document_id}"
    upload_url = storage.sign_upload_url(storage_key, upload.file_size)

    if upload.course_id is None:
        course_title = write_course_title(db, user_id, ai, upload.batch_titles or [upload.title])
        lock_courses(db, user_id)
        course = add_titled_course(db, user_id, course_title)
    else:
        lock_courses(db, user_id)
        course = get_editable_course(db, user_id, upload.course_id)

    document = Document(
        id=document_id,
        user_id=user_id,
        title=upload.title,
        display_name=upload.title,
        file_type=file_type,
        file_size=upload.file_size,
        storage_key=storage_key,
        upload_status="pending",
        course_id=course.id,
    )
    db.add(document)
    db.commit()

    return UploadResponse(
        document_id=document_id, course_id=course.id, upload_url=upload_url, headers=storage.UPLOAD_HEADERS
    )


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
        discard_upload(db, user_id, document)
        raise HTTPException(status_code=422, detail=str(error)) from None

    document = lock_document(db, user_id, document_id)
    if document.upload_status != "pending":
        db.commit()
        return document
    document.file_type = file_type
    document.upload_status = "available"
    queue_for_indexing(document)
    db.commit()
    queue.send_document(db, document.id)
    return document


def lock_document(db: Session, user_id: UUID, document_id: UUID) -> Document:
    query = select(Document).where(Document.id == document_id, Document.user_id == user_id)
    document = db.scalar(query.with_for_update().execution_options(populate_existing=True))
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found.")
    return document


def discard_upload(db: Session, user_id: UUID, document: Document) -> None:
    lock_courses(db, user_id)
    emptied = find_emptied_courses(db, user_id, [document.id])
    storage_key = document.storage_key
    db.delete(document)
    delete_emptied_courses(db, emptied)
    db.commit()
    storage.delete_quietly(storage_key)
