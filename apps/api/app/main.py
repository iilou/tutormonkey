import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core import tracing
from app.core.config import settings
from app.core.storage import StorageError
from app.features.annotations.router import router as annotations_router
from app.features.chat.router import router as chat_router
from app.features.conversations.router import router as conversations_router
from app.features.courses.router import router as courses_router
from app.features.documents.router import router as documents_router
from app.features.profile.router import router as profile_router

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    warn_about_empty_budgets()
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

app.include_router(documents_router)
app.include_router(conversations_router)
app.include_router(chat_router)
app.include_router(annotations_router)
app.include_router(courses_router)
app.include_router(profile_router)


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


def warn_about_empty_budgets() -> None:
    budgets = {
        "CHAT_DAILY_LIMIT_USD": settings.chat_daily_limit_usd,
        "EMBEDDING_DAILY_LIMIT_USD": settings.embedding_daily_limit_usd,
        "RERANK_DAILY_LIMIT_USD": settings.rerank_daily_limit_usd,
    }
    empty_budgets = [name for name, limit in budgets.items() if limit <= 0]
    if settings.is_production and empty_budgets:
        logger.warning("These budgets are 0, so the paid features behind them are off: %s", ", ".join(empty_budgets))
