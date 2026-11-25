import asyncio
import logging
from collections.abc import AsyncIterator, Collection
from contextlib import AsyncExitStack, asynccontextmanager

from anthropic import AsyncAnthropic
from httpx import HTTPError, Request
from ollama import AsyncClient as OllamaClient, ResponseError
from openai import AsyncOpenAI

from app.core.chat_models import OLLAMA_CHAT_MODEL, ChatModel
from app.core.config import Settings
from app.integrations.anthropic_chat import AnthropicChatProvider
from app.integrations.chat_provider import ChatProvider
from app.integrations.deepseek_chat import DeepSeekChatProvider
from app.integrations.ollama_chat import OllamaChatProvider
from app.integrations.openai_chat import OpenAIChatProvider

logger = logging.getLogger(__name__)
OLLAMA_PROBE_TIMEOUT_SECONDS = 3


def model_available(model: ChatModel, settings: Settings, configured_providers: Collection[str]) -> bool:
    return model.provider in configured_providers and (
        settings.ollama_enabled if model.local else settings.chat_budget_configured
    )


@asynccontextmanager
async def configured_chat_providers(settings: Settings) -> AsyncIterator[dict[str, ChatProvider]]:
    providers: dict[str, ChatProvider] = {}
    async with AsyncExitStack() as stack:
        if settings.chat_budget_configured:
            # SDK debug logs can contain request payloads.
            for sdk in ("openai", "anthropic"):
                logging.getLogger(sdk).setLevel(logging.WARNING)
            if settings.openai_api_key:
                client = await stack.enter_async_context(AsyncOpenAI(
                    api_key=settings.openai_api_key.get_secret_value(), base_url="https://api.openai.com/v1",
                ))
                providers["openai"] = OpenAIChatProvider(client)
            if settings.deepseek_api_key:
                client = await stack.enter_async_context(AsyncOpenAI(
                    api_key=settings.deepseek_api_key.get_secret_value(), base_url="https://api.deepseek.com",
                ))
                providers["deepseek"] = DeepSeekChatProvider(client)
            if settings.anthropic_api_key:
                anthropic = await stack.enter_async_context(AsyncAnthropic(
                    api_key=settings.anthropic_api_key.get_secret_value(), base_url="https://api.anthropic.com",
                ))
                providers["anthropic"] = AnthropicChatProvider(anthropic)
        if settings.ollama_enabled:
            ollama = await stack.enter_async_context(OllamaClient(
                host="http://127.0.0.1:11434", follow_redirects=False, trust_env=False,
                event_hooks={"request": [_strip_ollama_cloud_credentials]},
            ))
            try:
                installed = await asyncio.wait_for(ollama.list(), timeout=OLLAMA_PROBE_TIMEOUT_SECONDS)
            except (ConnectionError, TimeoutError, HTTPError, ResponseError, ValueError):
                logger.warning("The local Ollama model catalog is unavailable.")
            else:
                if any(model.model == OLLAMA_CHAT_MODEL.id for model in installed.models):
                    providers["ollama"] = OllamaChatProvider(ollama)
        yield providers


async def _strip_ollama_cloud_credentials(request: Request) -> None:
    # The SDK can load a cloud key from the process environment even for loopback.
    request.headers.pop("authorization", None)
