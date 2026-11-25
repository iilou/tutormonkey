import asyncio
import json
import logging
from collections.abc import AsyncGenerator, Awaitable, Callable
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.exc import SQLAlchemyError
from starlette.concurrency import run_in_threadpool
from starlette.responses import StreamingResponse
from starlette.types import Receive, Scope, Send

from app.api.dependencies import require_user_id
from app.api.errors import ErrorResponse
from app.core.chat_models import CHAT_MODELS
from app.integrations.chat_clients import model_available
from app.schemas.chat_request import ChatStreamInput
from app.services.chat_prompt import InvalidContextLocation, PromptTooLong
from app.services.chat_request_service import ChatRequestService
from app.services.chat_stream import ChatStream, StreamEvent

router = APIRouter(tags=["chat requests"])
logger = logging.getLogger(__name__)


class ChatEventResponse(StreamingResponse):
    def __init__(self, events: AsyncGenerator[StreamEvent, None], close: Callable[[], Awaitable[None]]) -> None:
        self.events = events
        self.close = close
        super().__init__(self.encode_events(), media_type="text/event-stream", headers={
            "Cache-Control": "private, no-store",
            "X-Accel-Buffering": "no",
        })

    async def encode_events(self) -> AsyncGenerator[str, None]:
        try:
            async for event, data in self.events:
                yield f"event: {event}\ndata: {json.dumps(data)}\n\n"
        except SQLAlchemyError:
            logger.warning("A chat stream could not write its request state.")
            error = {"code": "stream_unavailable", "detail": "Couldn’t save the reply. Check the conversation history."}
            yield f"event: error\ndata: {json.dumps(error)}\n\n"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        # Listen even while the provider is quiet and the server has no bytes to send.
        streaming = asyncio.create_task(self.stream_response(send))
        disconnect = asyncio.create_task(self.listen_for_disconnect(receive))
        try:
            done, _ = await asyncio.wait((streaming, disconnect), return_when=asyncio.FIRST_COMPLETED)
            if streaming in done:
                await streaming
        except OSError:
            pass
        finally:
            for task in (streaming, disconnect):
                if not task.done():
                    task.cancel()
            await asyncio.gather(streaming, disconnect, return_exceptions=True)
            try:
                await self.events.aclose()
            finally:
                try:
                    await self.close()
                except SQLAlchemyError:
                    logger.warning("Chat stream cleanup deferred to stale-request recovery.")


@router.post(
    "/conversations/{conversation_id}/messages/stream",
    response_class=StreamingResponse,
    responses={
        200: {"content": {"text/event-stream": {}}},
        **{status: {"model": ErrorResponse} for status in (401, 404, 409, 413, 422, 429, 503)},
    },
)
async def stream_chat(
    conversation_id: UUID, data: ChatStreamInput, request: Request,
    user_id: Annotated[UUID, Depends(require_user_id)],
    key: Annotated[UUID, Header(alias="Idempotency-Key")],
) -> ChatEventResponse:
    model = CHAT_MODELS.get(data.model)
    if model is None:
        raise HTTPException(status_code=422, detail="Choose an available model.")
    sessions = request.app.state.database_sessions
    settings = request.app.state.settings
    providers = request.app.state.chat_providers
    if sessions is None or not model_available(model, settings, providers):
        raise HTTPException(status_code=503, detail="This model is unavailable.")

    service = ChatRequestService(sessions, settings)
    try:
        reservation = await run_in_threadpool(service.reserve_chat, user_id, conversation_id, key, data, model=model)
    except InvalidContextLocation as error:
        raise HTTPException(status_code=422, detail=str(error)) from None
    except PromptTooLong as error:
        raise HTTPException(status_code=413, detail=str(error)) from None
    stream = ChatStream(reservation, service, providers[model.provider])
    return ChatEventResponse(stream.events(), stream.close)
