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
from app.features.documents.router import router as documents_router


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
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
