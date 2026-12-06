import logging
from functools import cache

from langfuse import Langfuse, get_client

from app.core.config import settings

logger = logging.getLogger(__name__)

DISABLED_KEY = "tracing-off"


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
