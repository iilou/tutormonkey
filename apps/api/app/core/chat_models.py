from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

ModelTier = Literal["Economy", "Intermediate", "General purpose", "Free local testing"]


@dataclass(frozen=True, slots=True)
class ChatModel:
    provider: str
    id: str
    label: str
    tier: ModelTier
    max_input_tokens: int
    max_output_tokens: int
    input_usd_per_million: Decimal
    output_usd_per_million: Decimal

    @property
    def local(self) -> bool:
        return self.provider == "ollama"

    @property
    def provider_key(self) -> str:
        return self.id if self.local else self.provider


DEFAULT_CHAT_MODEL = ChatModel(
    provider="openai",
    id="gpt-6-luna",
    label="GPT-6 Luna",
    tier="Economy",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal("0.10"),
    output_usd_per_million=Decimal("0.50"),
)

CLAUDE_HAIKU_MODEL = ChatModel(
    provider="anthropic",
    id="claude-haiku-5-5",
    label="Claude Haiku 5.5",
    tier="Economy",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal("0.10"),
    output_usd_per_million=Decimal("0.50"),
)

GPT_TERRA_MODEL = ChatModel(
    provider="openai",
    id="gpt-6.1-terra",
    label="GPT-6.1 Terra",
    tier="Intermediate",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal("1.00"),
    output_usd_per_million=Decimal("5.00"),
)

GPT_SOL_MODEL = ChatModel(
    provider="openai",
    id="gpt-6.2-sol",
    label="GPT-6.2 Sol",
    tier="General purpose",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal("2.00"),
    output_usd_per_million=Decimal("10.00"),
)

CLAUDE_SONNET_MODEL = ChatModel(
    provider="anthropic",
    id="claude-sonnet-5-5",
    label="Claude Sonnet 5.5",
    tier="General purpose",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal("2.00"),
    output_usd_per_million=Decimal("10.00"),
)

OLLAMA_CHAT_MODEL = ChatModel(
    provider="ollama",
    id="qwen3:4b",
    label="Qwen3 4B (local)",
    tier="Free local testing",
    max_input_tokens=8_192,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal(0),
    output_usd_per_million=Decimal(0),
)

LLAMA_CHAT_MODEL = ChatModel(
    provider="ollama",
    id="llama3.2:3b",
    label="Llama 3.2 3B (local)",
    tier="Free local testing",
    max_input_tokens=8_192,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal(0),
    output_usd_per_million=Decimal(0),
)

CHAT_MODELS = {
    model.id: model
    for model in (
        DEFAULT_CHAT_MODEL, CLAUDE_HAIKU_MODEL, GPT_TERRA_MODEL,
        GPT_SOL_MODEL, CLAUDE_SONNET_MODEL, OLLAMA_CHAT_MODEL, LLAMA_CHAT_MODEL,
    )
}

PROVIDER_LABELS = {
    "openai": "OpenAI",
    "anthropic": "Anthropic",
    "ollama": "Ollama",
}
