from uuid import UUID, uuid4

from app.integrations.r2 import (
    UPLOAD_HEADERS, ObjectMissing, R2Storage, StorageUnavailable, UnexpectedObjectSize,
)
from app.models.document import Document
from app.repositories.document_repository import DocumentRepository
from app.schemas.document import (
    CreateDocumentUpload, DocumentContentUrl, DocumentResponse, DocumentUploadResponse,
)
from app.services.document_validation import InvalidDocument, validate_document


class DocumentNotFound(Exception):
    pass


class UploadTooLarge(Exception):
    pass


class UploadConflict(Exception):
    pass


class DocumentService:
    def __init__(self, repository: DocumentRepository) -> None:
        self.repository = repository

    def get_metadata(self, user_id: UUID, document_id: UUID) -> DocumentResponse:
        return DocumentResponse.model_validate(self._owned(user_id, document_id))

    def list_metadata(self, user_id: UUID) -> list[DocumentResponse]:
        return [DocumentResponse.model_validate(row) for row in self.repository.list_owned(user_id)]

    def get_content_url(
        self, user_id: UUID, document_id: UUID, storage: R2Storage | None,
    ) -> DocumentContentUrl:
        document = self._owned(user_id, document_id)
        if document.upload_status != "available":
            raise UploadConflict("This document is not available to read.")
        if storage is None:
            raise StorageUnavailable()
        return DocumentContentUrl(content_url=storage.sign_download(document.storage_key))

    def _owned(self, user_id: UUID, document_id: UUID) -> Document:
        document = self.repository.find_owned(user_id, document_id)
        if document is None:
            raise DocumentNotFound()
        return document

    def authorize_upload(
        self, user_id: UUID, upload: CreateDocumentUpload, storage: R2Storage | None,
        max_bytes: int, lifetime: int,
    ) -> DocumentUploadResponse:
        if upload.file_size > max_bytes:
            raise UploadTooLarge(f"The file exceeds the {max_bytes:,}-byte upload limit.")
        if storage is None:
            raise StorageUnavailable()

        document_id = uuid4()
        key = f"documents/{user_id}/{document_id}"
        signed_url = storage.sign_upload(key, upload.file_size, lifetime)
        self.repository.add(Document(
            id=document_id,
            user_id=user_id,
            title=upload.title,
            file_type="pdf" if upload.title.lower().endswith(".pdf") else "text",
            file_size=upload.file_size,
            storage_key=key,
            upload_status="pending",
        ))
        self.repository.session.commit()
        return DocumentUploadResponse(
            document_id=document_id, upload_url=signed_url, headers=UPLOAD_HEADERS,
        )

    def complete_upload(
        self, user_id: UUID, document_id: UUID, storage: R2Storage | None, max_bytes: int,
    ) -> DocumentResponse:
        document = self._owned(user_id, document_id)
        if document.upload_status == "available":
            return DocumentResponse.model_validate(document)
        if document.upload_status == "failed":
            raise UploadConflict("This upload failed verification. Start a new upload.")
        if storage is None:
            raise StorageUnavailable()

        title, key, size, file_type = (
            document.title, document.storage_key, document.file_size, document.file_type,
        )
        # Release the read transaction before contacting storage or parsing the file.
        self.repository.session.rollback()
        try:
            if not 0 < size <= max_bytes:
                raise InvalidDocument("The pending file exceeds the current upload limits.")
            try:
                data = storage.read_upload(key, size)
            except ObjectMissing:
                raise UploadConflict("The file has not reached storage. Upload it again.") from None
            except UnexpectedObjectSize:
                raise InvalidDocument("The uploaded size did not match the selected file.") from None
            verified_type = validate_document(data, title)
        except InvalidDocument:
            self.repository.finish_pending(user_id, document_id, status="failed", file_type=file_type)
            self.repository.session.commit()
            raise

        verified = self.repository.finish_pending(
            user_id, document_id, status="available", file_type=verified_type,
        )
        if verified is None:
            current = self._owned(user_id, document_id)
            if current.upload_status != "available":
                raise UploadConflict("The upload is no longer pending. Start a new upload.")
            return DocumentResponse.model_validate(current)
        result = DocumentResponse.model_validate(verified)
        self.repository.session.commit()
        return result
