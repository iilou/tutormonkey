import asyncio
import logging

from sqlalchemy.exc import SQLAlchemyError

from app.services.chat_request_service import ChatRequestService

RECOVERY_INTERVAL_SECONDS = 30
logger = logging.getLogger(__name__)


async def recover_chat_requests(service: ChatRequestService, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            await asyncio.to_thread(service.recover_stale)
        except SQLAlchemyError:
            logger.warning("Chat request recovery could not reach or update the database.")
        try:
            await asyncio.wait_for(stop.wait(), timeout=RECOVERY_INTERVAL_SECONDS)
        except TimeoutError:
            continue
