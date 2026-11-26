from uuid import UUID, uuid4

from app.integrations.r2 import (
    UPLOAD_HEADERS, ObjectMissing, R2Storage, StorageUnavailable, UnexpectedObjectSize,
)
from app.models.document import Document
from app.repositories.document_repository import DocumentRepository
from app.repositories.ingestion_repository import IngestionRepository
from app.schemas.document import (
    CreateDocumentUpload, DeletionResponse, DocumentContentUrl, DocumentResponse,
    DocumentUploadResponse, PdfReadingPosition, TextReadingPosition,
)
from app.services.document_validation import InvalidDocument, validate_document


class DocumentNotFound(Exception):
    pass


class UploadTooLarge(Exception):
    pass


class UploadConflict(Exception):
    pass


class DocumentService:
    def __init__(
        self, repository: DocumentRepository, storage: R2Storage | None,
        *, upload_max_bytes: int, upload_url_ttl_seconds: int,
    ) -> None:
        self.repository = repository
        self.storage = storage
        self.upload_max_bytes = upload_max_bytes
        self.upload_url_ttl_seconds = upload_url_ttl_seconds

    def get_metadata(self, user_id: UUID, document_id: UUID) -> DocumentResponse:
        return DocumentResponse.model_validate(self._owned(user_id, document_id))

    def list_metadata(self, user_id: UUID) -> list[DocumentResponse]:
        return [DocumentResponse.model_validate(row) for row in self.repository.list_owned(user_id)]

    def list_deletions(self, user_id: UUID) -> list[DeletionResponse]:
        return [DeletionResponse.model_validate(row) for row in self.repository.list_deletions(user_id)]

    def save_position(
        self, user_id: UUID, document_id: UUID, position: PdfReadingPosition | TextReadingPosition,
    ) -> None:
        document = self._available(user_id, document_id)
        if (document.file_type == "pdf") != isinstance(position, PdfReadingPosition):
            raise InvalidDocument("The reading position does not match the document type.")
        if isinstance(position, TextReadingPosition) and position.offset > document.file_size:
            raise InvalidDocument("The reading position falls outside the file.")

        updated = self.repository.update_position(user_id, document_id, position.model_dump())
        if updated is None:
            raise DocumentNotFound()
        self.repository.session.commit()

    def delete_document(self, user_id: UUID, document_id: UUID) -> None:
        key = self.repository.mark_deleting(user_id, document_id)
        if key is None:
            raise DocumentNotFound()
        self.repository.session.commit()
        self._require_storage().delete(key)
        self.repository.remove_deleting(user_id, document_id)
        self.repository.session.commit()

    def get_content_url(self, user_id: UUID, document_id: UUID) -> DocumentContentUrl:
        document = self._available(user_id, document_id)
        return DocumentContentUrl(content_url=self._require_storage().sign_download(document.storage_key))

    def _available(self, user_id: UUID, document_id: UUID) -> Document:
        document = self._owned(user_id, document_id)
        if document.upload_status != "available":
            raise UploadConflict("This document is not available to read.")
        return document

    def _require_storage(self) -> R2Storage:
        if self.storage is None:
            raise StorageUnavailable()
        return self.storage

    def _owned(self, user_id: UUID, document_id: UUID) -> Document:
        document = self.repository.find_owned(user_id, document_id)
        if document is None:
            raise DocumentNotFound()
        return document

    def authorize_upload(
        self, user_id: UUID, upload: CreateDocumentUpload,
    ) -> DocumentUploadResponse:
        if upload.file_size > self.upload_max_bytes:
            raise UploadTooLarge(f"The file exceeds the {self.upload_max_bytes:,}-byte upload limit.")

        document_id = uuid4()
        key = f"documents/{user_id}/{document_id}"
        signed_url = self._require_storage().sign_upload(
            key, upload.file_size, self.upload_url_ttl_seconds,
        )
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
        self, user_id: UUID, document_id: UUID,
    ) -> DocumentResponse:
        document = self._owned(user_id, document_id)
        if document.upload_status == "available":
            return DocumentResponse.model_validate(document)
        if document.upload_status == "failed":
            raise UploadConflict("This upload failed verification. Start a new upload.")
        storage = self._require_storage()

        title, key, size, file_type = (
            document.title, document.storage_key, document.file_size, document.file_type,
        )
        # Release the read transaction before contacting storage or parsing the file.
        self.repository.session.rollback()
        try:
            if not 0 < size <= self.upload_max_bytes:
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
        IngestionRepository(self.repository.session).create_initial_job(document_id)
        result = DocumentResponse.model_validate(verified)
        self.repository.session.commit()
        return result
