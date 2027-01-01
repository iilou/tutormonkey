from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from app.core.ai.chat.providers import PROVIDERS, Provider, is_provider_available

CostLevel = Literal["free", "cheap", "pricey"]
AnthropicThinking = Literal["disabled", "between_tools"]


@dataclass(frozen=True)
class ChatModel:
    id: str
    label: str
    provider: Provider
    tier: str
    cost_level: CostLevel
    input_usd_per_million: Decimal
    output_usd_per_million: Decimal
    max_input_tokens: int = 24_576
    max_output_tokens: int = 1_024
    thinking: bool = False
    reads_images: bool = False
    anthropic_thinking: AnthropicThinking = "disabled"

    @property
    def is_local(self) -> bool:
        return PROVIDERS[self.provider].is_local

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
        cost_level="cheap",
        input_usd_per_million=Decimal("0.10"),
        output_usd_per_million=Decimal("0.50"),
        reads_images=True,
    ),
    ChatModel(
        id="claude-haiku-5-5",
        label="Claude Haiku 5.5",
        provider="anthropic",
        tier="Economy",
        cost_level="cheap",
        input_usd_per_million=Decimal("0.10"),
        output_usd_per_million=Decimal("0.50"),
        reads_images=True,
    ),
    ChatModel(
        id="gpt-6.2-sol",
        label="GPT-6.2 Sol",
        provider="openai",
        tier="General purpose",
        cost_level="pricey",
        input_usd_per_million=Decimal("2.00"),
        output_usd_per_million=Decimal("10.00"),
        reads_images=True,
        thinking=True,
    ),
    ChatModel(
        id="claude-sonnet-5-5",
        label="Claude Sonnet 5.5",
        provider="anthropic",
        tier="General purpose",
        cost_level="pricey",
        input_usd_per_million=Decimal("2.00"),
        output_usd_per_million=Decimal("10.00"),
        reads_images=True,
        anthropic_thinking="between_tools",
    ),
    ChatModel(
        id="qwen3:4b",
        label="Qwen3 4B (local)",
        provider="ollama",
        tier="Free local testing",
        cost_level="free",
        input_usd_per_million=Decimal(0),
        output_usd_per_million=Decimal(0),
        max_input_tokens=8_192,
    ),
    ChatModel(
        id="llama3.2:3b",
        label="Llama 3.2 3B (local)",
        provider="ollama",
        tier="Free local testing",
        cost_level="free",
        input_usd_per_million=Decimal(0),
        output_usd_per_million=Decimal(0),
        max_input_tokens=8_192,
    ),
]


def available_chat_models() -> list[ChatModel]:
    return [model for model in CHAT_MODELS if is_provider_available(model.provider)]


def find_available_chat_model(model_id: str) -> ChatModel | None:
    for model in available_chat_models():
        if model.id == model_id:
            return model
    return None


def find_cheapest_chat_model() -> ChatModel | None:
    models = available_chat_models()
    for cost_level in ("cheap", "free"):
        for model in models:
            if model.cost_level == cost_level:
                return model
    return None


def find_cheapest_image_model() -> ChatModel | None:
    models = [model for model in available_chat_models() if model.reads_images]
    return min(models, key=lambda model: model.input_usd_per_million, default=None)
