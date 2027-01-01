import json
import logging
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.db import Db
from app.features.indexing.ai import IndexingAi, get_indexing_ai
from app.features.indexing.attempts import attempt_document
from app.features.indexing.claims import claim_document, is_being_indexed
from app.features.indexing.deadline import stop_after_deadline

router = APIRouter(tags=["indexing"])

logger = logging.getLogger("indexing")


async def read_document_id(request: Request) -> UUID | None:
    body = await request.body()
    try:
        return UUID(json.loads(body)["document_id"])
    except (ValueError, KeyError, TypeError, AttributeError):
        logger.warning("Dropping a job without a valid document id: %r", body[:200])
        return None


@router.post("/index", status_code=204)
def run_index_job(
    document_id: Annotated[UUID | None, Depends(read_document_id)],
    db: Db,
    ai: Annotated[IndexingAi, Depends(get_indexing_ai)],
) -> None:
    if document_id is None:
        return

    document = claim_document(db, document_id)
    if document is None:
        if is_being_indexed(db, document_id):
            raise HTTPException(status_code=409, detail="Another run is indexing this document.")
        logger.info("Document %s needs no indexing. Skipping.", document_id)
        return

    with stop_after_deadline(document_id):
        is_finished = attempt_document(db, document, ai)
    if not is_finished:
        raise HTTPException(status_code=503, detail="Indexing failed for now. Call again later.")
