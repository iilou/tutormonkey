from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Literal, Protocol

PROVIDER_TIMEOUT_SECONDS = 45
FinishReason = Literal[
    "completed", "output_limit", "failed", "timed_out", "interrupted", "rate_limited", "unavailable",
]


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
    reason: FinishReason
    usage: ProviderUsage | None = None
    model_id: str | None = None


ProviderEvent = TextDelta | ProviderFinished


class ChatProvider(Protocol):
    def stream(self, request: ProviderRequest) -> AsyncGenerator[ProviderEvent, None]: ...


def http_failure(status: int | None) -> FinishReason:
    if status == 429:
        return "rate_limited"
    if status in (401, 403, 404) or (status is not None and status >= 500):
        return "unavailable"
    return "failed"


def reported_usage(input_tokens: int | None, output_tokens: int | None) -> ProviderUsage | None:
    if type(input_tokens) is not int or type(output_tokens) is not int:
        return None
    if not (0 <= input_tokens <= 2**63 - 1 and 0 <= output_tokens <= 2**63 - 1):
        return None
    return ProviderUsage(input_tokens, output_tokens)
