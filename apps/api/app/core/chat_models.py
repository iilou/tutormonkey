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
