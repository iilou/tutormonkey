from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Literal, Protocol


@dataclass(frozen=True, slots=True)
class PromptMessage:
    role: Literal["user", "assistant"]
    content: str


@dataclass(frozen=True, slots=True)
class ProviderRequest:
    model_id: str
    instructions: str
    messages: tuple[PromptMessage, ...]
    max_output_tokens: int


@dataclass(frozen=True, slots=True)
class ProviderUsage:
    input_tokens: int
    output_tokens: int


@dataclass(frozen=True, slots=True)
class TextDelta:
    text: str


@dataclass(frozen=True, slots=True)
class ProviderFinished:
    reason: Literal["completed", "output_limit", "failed", "timed_out", "interrupted"]
    usage: ProviderUsage | None = None


ProviderEvent = TextDelta | ProviderFinished


class ChatProvider(Protocol):
    def stream(self, request: ProviderRequest) -> AsyncGenerator[ProviderEvent, None]: ...
