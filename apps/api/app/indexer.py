import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core import tracing
from app.features.indexing.router import router as indexing_router

TRACE_SECONDS = 30


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    langfuse = tracing.start_tracing()
    yield
    langfuse.shutdown()


app = FastAPI(title="TutorMonkey indexer", openapi_url=None, lifespan=lifespan)
app.add_middleware(tracing.SendTracesBeforeResponseEnds, max_seconds=TRACE_SECONDS)
app.include_router(indexing_router)
