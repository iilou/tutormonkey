import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core import tracing
from app.core.config import settings
from app.core.storage import StorageError
from app.features.bookmarks.router import router as bookmarks_router
from app.features.chat.router import router as chat_router
from app.features.conversations.router import router as conversations_router
from app.features.courses.router import router as courses_router
from app.features.credits.router import router as credits_router
from app.features.documents.router import router as documents_router
from app.features.notes.router import router as notes_router
from app.features.profile.router import router as profile_router
from app.features.quizzes.router import router as quizzes_router

TRACE_SECONDS = 2

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    check_indexing_queue()
    warn_about_empty_global_limit()
    langfuse = tracing.start_tracing()
    yield
    langfuse.shutdown()


app = FastAPI(
    title="TutorMonkey API",
    openapi_url="/openapi.json" if settings.api_docs_enabled else None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.app_url],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.add_middleware(tracing.SendTracesBeforeResponseEnds, max_seconds=TRACE_SECONDS)

app.include_router(documents_router)
app.include_router(bookmarks_router)
app.include_router(conversations_router)
app.include_router(chat_router)
app.include_router(notes_router)
app.include_router(courses_router)
app.include_router(profile_router)
app.include_router(credits_router)
app.include_router(quizzes_router)


@app.middleware("http")
async def never_cache_private_data(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.exception_handler(StorageError)
def storage_unavailable(request: Request, error: StorageError) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": "File storage is unavailable. Try again."})


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


def check_indexing_queue() -> None:
    needed = {
        "INDEXING_QUEUE": settings.indexing_queue,
        "INDEXER_URL": settings.indexer_url,
        "QUEUE_SERVICE_ACCOUNT": settings.queue_service_account,
    }
    missing = [name for name, value in needed.items() if value is None]
    if settings.is_production and missing:
        raise RuntimeError(f"{', '.join(missing)} must be set in production, or uploads are never indexed.")


def warn_about_empty_global_limit() -> None:
    is_limit_empty = settings.global_daily_limit_usd <= 0
    if settings.is_production and is_limit_empty:
        logger.warning("GLOBAL_DAILY_LIMIT_USD is 0, so every paid AI feature is off.")
