from collections.abc import Iterator
from dataclasses import dataclass
from typing import Literal, Protocol

from app.core.ai.chat_models import ChatModel

TIMEOUT_SECONDS = 45

BUSY_MESSAGE = "The model provider is busy. Try again in a minute."
TIMEOUT_MESSAGE = "The model took too long to respond."
UNAVAILABLE_MESSAGE = "The model provider is unavailable. Try another model or try again later."
FAILED_MESSAGE = "The model couldn't finish this reply."


@dataclass(frozen=True)
class PromptMessage:
    role: Literal["user", "assistant"]
    content: str


@dataclass(frozen=True)
class ChatRequest:
    model: ChatModel
    instructions: str
    messages: list[PromptMessage]


@dataclass(frozen=True)
class TextDelta:
    text: str


@dataclass(frozen=True)
class ChatFinished:
    input_tokens: int
    output_tokens: int
    hit_output_limit: bool = False


ChatEvent = TextDelta | ChatFinished


class ChatProviderError(Exception):
    pass


class ChatProvider(Protocol):
    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]: ...


def get_chat_provider(model: ChatModel) -> ChatProvider:
    if model.provider == "openai":
        from app.core.ai.openai_chat import OpenAIChat

        return OpenAIChat()
    if model.provider == "anthropic":
        from app.core.ai.anthropic_chat import AnthropicChat

        return AnthropicChat()
    from app.core.ai.ollama_chat import OllamaChat

    return OllamaChat()
