from uuid import UUID

from pydantic import TypeAdapter, ValidationError

from app.models.annotation import Annotation
from app.repositories.annotation_repository import AnnotationRepository
from app.repositories.document_repository import DocumentRepository
from app.schemas.annotation import AnnotationResponse
from app.schemas.reader_context import MAX_SELECTIONS, ReaderSource, TextSource
from app.services.document_service import DocumentNotFound

source_adapter = TypeAdapter(ReaderSource)


class AnnotationNotFound(Exception):
    pass


class AnnotationResponseNotFound(Exception):
    pass


class InvalidAnnotationSources(Exception):
    pass


class AnnotationService:
    def __init__(self, repository: AnnotationRepository, documents: DocumentRepository) -> None:
        self.repository = repository
        self.documents = documents

    def list_annotations(self, user_id: UUID, document_id: UUID) -> list[AnnotationResponse]:
        annotations = self.repository.list_owned(user_id, document_id)
        if annotations is None:
            raise DocumentNotFound()
        return [AnnotationResponse.model_validate(annotation) for annotation in annotations]

    def save_annotation(self, user_id: UUID, document_id: UUID, message_id: UUID) -> AnnotationResponse:
        message = self.repository.find_owned_response(user_id, document_id, message_id)
        dependencies = set(message.evidence_document_ids) if message is not None else set()
        locked = self.documents.lock_available_ids(user_id, dependencies | {document_id})
        document = self.documents.find_owned(user_id, document_id)
        if document is None or document.upload_status != "available":
            raise DocumentNotFound()
        if not locked:
            raise AnnotationResponseNotFound()
        message = self.repository.find_owned_response(user_id, document_id, message_id)
        if message is None or not message.content.strip():
            raise AnnotationResponseNotFound()
        existing = self.repository.find_by_message(document_id, message_id)
        if existing is not None:
            return AnnotationResponse.model_validate(existing)

        sources = snapshot_sources(message.selected_context, document.file_type, document.file_size)
        annotation = Annotation(
            document_id=document_id, message_id=message_id, content=message.content,
            sources=[source.model_dump() for source in sources],
            citations=message.citations,
            evidence_document_ids=message.evidence_document_ids,
        )
        session = self.repository.session
        session.add(annotation)
        session.flush()
        result = AnnotationResponse.model_validate(annotation)
        session.commit()
        return result

    def delete_annotation(self, user_id: UUID, annotation_id: UUID) -> None:
        if self.repository.delete_owned(user_id, annotation_id) is None:
            raise AnnotationNotFound()
        self.repository.session.commit()


def snapshot_sources(
    passages: list[dict] | None, file_type: str, file_size: int,
) -> list[ReaderSource]:
    if passages is None:
        return []
    if not isinstance(passages, list) or len(passages) > MAX_SELECTIONS:
        raise InvalidAnnotationSources()
    sources: dict[ReaderSource, None] = {}
    for passage in passages:
        if not isinstance(passage, dict):
            raise InvalidAnnotationSources()
        try:
            source = source_adapter.validate_python({key: value for key, value in passage.items() if key != "text"})
        except ValidationError:
            raise InvalidAnnotationSources() from None
        if source.kind != file_type or (isinstance(source, TextSource) and source.end > file_size):
            raise InvalidAnnotationSources()
        sources[source] = None
    return list(sources)
