import asyncio
import logging
from functools import cache

from langfuse import Langfuse, get_client
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import settings

logger = logging.getLogger(__name__)

DISABLED_KEY = "tracing-off"
UNTRACED_METHODS = {"GET", "HEAD", "OPTIONS"}


class SendTracesBeforeResponseEnds:
    def __init__(self, app: ASGIApp, max_seconds: float) -> None:
        self.app = app
        self.max_seconds = max_seconds

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] in UNTRACED_METHODS:
            await self.app(scope, receive, send)
            return

        async def send_after_traces(message: Message) -> None:
            is_end = message["type"] == "http.response.body" and not message.get("more_body", False)
            if is_end:
                await send_traces(self.max_seconds)
            await send(message)

        await self.app(scope, receive, send_after_traces)


async def send_traces(max_seconds: float) -> None:
    try:
        await asyncio.wait_for(asyncio.to_thread(start_tracing().flush), max_seconds)
    except TimeoutError:
        logger.warning("Sending the traces took over %s seconds, so the response didn't wait for them.", max_seconds)
    except Exception:
        logger.warning("Couldn't send the traces before the response ended.", exc_info=True)


@cache
def start_tracing() -> Langfuse:
    if not should_trace():
        return disabled_client()
    try:
        return Langfuse(
            public_key=settings.langfuse_public_key,
            secret_key=settings.langfuse_secret_key.get_secret_value(),
            base_url=settings.langfuse_base_url,
            environment=settings.environment,
        )
    except Exception:
        logger.warning("Tracing is off: the Langfuse client couldn't start.", exc_info=True)
        return disabled_client()


def should_trace() -> bool:
    has_keys = settings.langfuse_public_key is not None and settings.langfuse_secret_key is not None
    return settings.tracing_enabled and has_keys


def disabled_client() -> Langfuse:
    return Langfuse(public_key=DISABLED_KEY, secret_key=DISABLED_KEY, tracing_enabled=False)


def record_fallback(step: str, reason: str) -> None:
    get_client().create_event(name=f"{step}-fallback", level="WARNING", status_message=reason)
