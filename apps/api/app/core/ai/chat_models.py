from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from app.core.config import settings

Provider = Literal["openai", "anthropic", "ollama"]


@dataclass(frozen=True)
class ChatModel:
    id: str
    label: str
    provider: Provider
    tier: str
    input_usd_per_million: Decimal
    output_usd_per_million: Decimal
    max_input_tokens: int = 24_576
    max_output_tokens: int = 1_024
    thinking: bool = False

    @property
    def is_local(self) -> bool:
        return self.provider == "ollama"

    def cost(self, input_tokens: int, output_tokens: int) -> Decimal:
        input_cost = input_tokens * self.input_usd_per_million
        output_cost = output_tokens * self.output_usd_per_million
        return (input_cost + output_cost) / 1_000_000


CHAT_MODELS = [
    ChatModel(
        id="gpt-6-luna",
        label="GPT-6 Luna",
        provider="openai",
        tier="Economy",
        input_usd_per_million=Decimal("0.10"),
        output_usd_per_million=Decimal("0.50"),
    ),
    ChatModel(
        id="claude-haiku-5-5",
        label="Claude Haiku 5.5",
        provider="anthropic",
        tier="Economy",
        input_usd_per_million=Decimal("0.10"),
        output_usd_per_million=Decimal("0.50"),
    ),
    ChatModel(
        id="gpt-6.1-terra",
        label="GPT-6.1 Terra",
        provider="openai",
        tier="Intermediate",
        input_usd_per_million=Decimal("1.00"),
        output_usd_per_million=Decimal("5.00"),
    ),
    ChatModel(
        id="gpt-6.2-sol",
        label="GPT-6.2 Sol",
        provider="openai",
        tier="General purpose",
        input_usd_per_million=Decimal("2.00"),
        output_usd_per_million=Decimal("10.00"),
        thinking=True,
    ),
    ChatModel(
        id="claude-sonnet-5-5",
        label="Claude Sonnet 5.5",
        provider="anthropic",
        tier="General purpose",
        input_usd_per_million=Decimal("2.00"),
        output_usd_per_million=Decimal("10.00"),
        thinking=True,
    ),
    ChatModel(
        id="qwen3:4b",
        label="Qwen3 4B (local)",
        provider="ollama",
        tier="Free local testing",
        input_usd_per_million=Decimal(0),
        output_usd_per_million=Decimal(0),
        max_input_tokens=8_192,
    ),
    ChatModel(
        id="llama3.2:3b",
        label="Llama 3.2 3B (local)",
        provider="ollama",
        tier="Free local testing",
        input_usd_per_million=Decimal(0),
        output_usd_per_million=Decimal(0),
        max_input_tokens=8_192,
    ),
]


def available_chat_models() -> list[ChatModel]:
    return [model for model in CHAT_MODELS if is_available(model)]


def find_available_chat_model(model_id: str) -> ChatModel | None:
    for model in available_chat_models():
        if model.id == model_id:
            return model
    return None


def is_available(model: ChatModel) -> bool:
    if model.is_local:
        return not settings.is_production

    has_spending_cap = settings.chat_daily_limit_usd > 0
    if model.provider == "openai":
        return has_spending_cap and settings.openai_api_key is not None
    if model.provider == "anthropic":
        return has_spending_cap and settings.anthropic_api_key is not None
    return False
