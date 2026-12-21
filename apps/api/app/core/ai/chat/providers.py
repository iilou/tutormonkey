from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from app.core.config import settings

if TYPE_CHECKING:
    from app.core.ai.chat.base import ChatProvider

Provider = Literal["openai", "anthropic", "ollama"]


@dataclass(frozen=True)
class ProviderSpec:
    is_local: bool
    has_api_key: Callable[[], bool]
    create: Callable[[], "ChatProvider"]


def create_openai() -> "ChatProvider":
    from app.core.ai.chat.openai_chat import OpenAIChat

    return OpenAIChat()


def create_anthropic() -> "ChatProvider":
    from app.core.ai.chat.anthropic_chat import AnthropicChat

    return AnthropicChat()


def create_ollama() -> "ChatProvider":
    from app.core.ai.chat.ollama_chat import OllamaChat

    return OllamaChat()


PROVIDERS: dict[Provider, ProviderSpec] = {
    "openai": ProviderSpec(
        is_local=False,
        has_api_key=lambda: settings.openai_api_key is not None,
        create=create_openai,
    ),
    "anthropic": ProviderSpec(
        is_local=False,
        has_api_key=lambda: settings.anthropic_api_key is not None,
        create=create_anthropic,
    ),
    "ollama": ProviderSpec(
        is_local=True,
        has_api_key=lambda: True,
        create=create_ollama,
    ),
}


def is_provider_available(provider: Provider) -> bool:
    spec = PROVIDERS[provider]
    if spec.is_local:
        return not settings.is_production
    has_spending_cap = settings.global_daily_limit_usd > 0
    return has_spending_cap and spec.has_api_key()
