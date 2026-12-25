import logging

from app.core.ai.chat.base import FAILED_MESSAGE, ChatProviderError

logger = logging.getLogger(__name__)


def describe_failure(error: Exception) -> str:
    if isinstance(error, ChatProviderError):
        return str(error)
    logger.error("A model call failed.", exc_info=error)
    return FAILED_MESSAGE
