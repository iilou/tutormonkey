from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True, slots=True)
class ChatModel:
    provider: str
    id: str
    label: str
    max_input_tokens: int
    max_output_tokens: int
    input_usd_per_million: Decimal
    output_usd_per_million: Decimal

    @property
    def local(self) -> bool:
        return self.provider == "ollama"


# Standard text rates. Keep live availability separate from the approved model configuration.
FIRST_CHAT_MODEL = ChatModel(
    provider="openai",
    id="gpt-5.4-mini-2026-03-17",
    label="GPT-5.4 mini",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal("0.75"),
    output_usd_per_million=Decimal("4.50"),
)

DEEPSEEK_CHAT_MODEL = ChatModel(
    provider="deepseek",
    id="deepseek-flash",
    label="DeepSeek Flash",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    # Peak rates with an uncached prompt are the conservative accounting basis.
    input_usd_per_million=Decimal("0.30"),
    output_usd_per_million=Decimal("1.20"),
)

ANTHROPIC_CHAT_MODEL = ChatModel(
    provider="anthropic",
    id="claude-haiku-5-5",
    label="Claude Haiku 5.5",
    max_input_tokens=24_576,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal("0.10"),
    output_usd_per_million=Decimal("0.50"),
)

OLLAMA_CHAT_MODEL = ChatModel(
    provider="ollama",
    id="qwen3:4b-q4_K_M",
    label="Qwen3 4B (local)",
    max_input_tokens=8_192,
    max_output_tokens=1_024,
    input_usd_per_million=Decimal(0),
    output_usd_per_million=Decimal(0),
)

CHAT_MODELS = {
    model.id: model
    for model in (FIRST_CHAT_MODEL, DEEPSEEK_CHAT_MODEL, ANTHROPIC_CHAT_MODEL, OLLAMA_CHAT_MODEL)
}

PROVIDER_LABELS = {
    "openai": "OpenAI",
    "deepseek": "DeepSeek",
    "anthropic": "Anthropic",
    "ollama": "Ollama",
}
