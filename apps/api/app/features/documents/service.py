from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import queue, storage
from app.core.courses import (
    check_emptying_is_confirmed,
    delete_emptied_courses,
    find_emptied_courses,
    lock_courses,
)
from app.core.document_files import delete_files, list_file_keys
from app.core.index_status import can_reindex, queue_for_indexing
from app.core.models import Document, DocumentSection
from app.features.documents.schemas import RenameRequest, SectionOut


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


def get_content_url(db: Session, user_id: UUID, document_id: UUID) -> str:
    document = get_available_document(db, user_id, document_id)
    return storage.sign_download_url(document.storage_key)


def retry_indexing(db: Session, user_id: UUID, document_id: UUID) -> Document:
    document = get_available_document(db, user_id, document_id)
    if not can_reindex(db, document):
        raise HTTPException(status_code=409, detail="This document is still being indexed. Try again in a few minutes.")

    queue_for_indexing(document)
    db.commit()
    queue.send_document(db, document.id)
    return document


def rename_document(db: Session, user_id: UUID, document_id: UUID, rename: RenameRequest) -> Document:
    document = get_owned_document(db, user_id, document_id)
    document.display_name = rename.display_name
    db.commit()
    return document


def delete_document(db: Session, user_id: UUID, document_id: UUID, confirm_emptied: bool) -> None:
    lock_courses(db, user_id)
    document = get_owned_document(db, user_id, document_id)
    emptied = find_emptied_courses(db, user_id, [document.id])
    check_emptying_is_confirmed(emptied, confirm_emptied)
    file_keys = list_file_keys(document)
    db.delete(document)
    delete_emptied_courses(db, emptied)
    db.commit()
    delete_files(file_keys)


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
