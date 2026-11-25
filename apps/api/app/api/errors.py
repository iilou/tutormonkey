from collections.abc import Mapping

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import OperationalError, TimeoutError as PoolTimeout
from starlette.exceptions import HTTPException

from app.integrations.r2 import StorageUnavailable
from app.services.annotation_service import (
    AnnotationNotFound, AnnotationResponseNotFound, InvalidAnnotationSources,
)
from app.services.chat_request_service import (
    ChatBudgetExceeded, ChatBudgetUnavailable, ChatRequestNotFound, IdempotencyConflict,
)
from app.services.conversation_service import ConversationNotFound
from app.services.document_service import DocumentNotFound, UploadConflict, UploadTooLarge
from app.services.document_validation import InvalidDocument

ERROR_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    413: "payload_too_large",
    422: "validation_error",
    429: "quota_exceeded",
    500: "internal_error",
    503: "service_unavailable",
}


class ErrorResponse(BaseModel):
    code: str
    detail: str


def error_response(
    status_code: int, detail: str, headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    payload = ErrorResponse(code=ERROR_CODES.get(status_code, "request_failed"), detail=detail)
    return JSONResponse(
        status_code=status_code,
        content=payload.model_dump(),
        headers={**(headers or {}), "Cache-Control": "private, no-store"},
    )


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(DocumentNotFound)
    async def missing_document(_: Request, __: DocumentNotFound) -> JSONResponse:
        return error_response(404, "Document not found")

    @app.exception_handler(ConversationNotFound)
    async def missing_conversation(_: Request, __: ConversationNotFound) -> JSONResponse:
        return error_response(404, "Conversation not found")

    @app.exception_handler(AnnotationNotFound)
    async def missing_annotation(_: Request, __: AnnotationNotFound) -> JSONResponse:
        return error_response(404, "Annotation not found")

    @app.exception_handler(AnnotationResponseNotFound)
    async def missing_response(_: Request, __: AnnotationResponseNotFound) -> JSONResponse:
        return error_response(404, "Completed response not found")

    @app.exception_handler(InvalidAnnotationSources)
    async def invalid_annotation_sources(_: Request, __: InvalidAnnotationSources) -> JSONResponse:
        return error_response(409, "The response has invalid source locations.")

    @app.exception_handler(ChatRequestNotFound)
    async def missing_chat_request(_: Request, __: ChatRequestNotFound) -> JSONResponse:
        return error_response(404, "Chat request not found")

    @app.exception_handler(IdempotencyConflict)
    async def conflicting_request_key(_: Request, __: IdempotencyConflict) -> JSONResponse:
        return error_response(409, "Use a new request key for a different conversation or model.")

    @app.exception_handler(ChatBudgetUnavailable)
    async def chat_budget_unavailable(_: Request, __: ChatBudgetUnavailable) -> JSONResponse:
        return error_response(503, "AI chat usage limits are not configured.")

    @app.exception_handler(ChatBudgetExceeded)
    async def chat_budget_exceeded(_: Request, exc: ChatBudgetExceeded) -> JSONResponse:
        if exc.scope == "user":
            return error_response(429, "Your daily AI budget is exhausted. It resets at midnight UTC.")
        return error_response(429, "The service-wide AI budget is exhausted.")

    @app.exception_handler(UploadTooLarge)
    async def upload_limit(_: Request, exc: UploadTooLarge) -> JSONResponse:
        return error_response(413, str(exc))

    @app.exception_handler(UploadConflict)
    async def upload_conflict(_: Request, exc: UploadConflict) -> JSONResponse:
        return error_response(409, str(exc))

    @app.exception_handler(InvalidDocument)
    async def invalid_document(_: Request, exc: InvalidDocument) -> JSONResponse:
        return error_response(422, str(exc))

    @app.exception_handler(StorageUnavailable)
    async def storage_unavailable(_: Request, __: StorageUnavailable) -> JSONResponse:
        return error_response(503, "Document storage is unavailable. Try again.")

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed"
        return error_response(exc.status_code, detail, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, __: RequestValidationError) -> JSONResponse:
        return error_response(422, "Invalid request")

    @app.exception_handler(OperationalError)
    @app.exception_handler(PoolTimeout)
    async def database_unavailable(_: Request, __: Exception) -> JSONResponse:
        return error_response(503, "Database unavailable")

    @app.exception_handler(Exception)
    async def internal_error(_: Request, __: Exception) -> JSONResponse:
        return error_response(500, "Internal server error")
