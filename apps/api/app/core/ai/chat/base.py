from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal, Protocol

from langfuse import get_client, observe

from app.core.ai.chat.models import ChatModel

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
    prompt_version: str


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
        from app.core.ai.chat.openai_chat import OpenAIChat

        return OpenAIChat()
    if model.provider == "anthropic":
        from app.core.ai.chat.anthropic_chat import AnthropicChat

        return AnthropicChat()
    from app.core.ai.chat.ollama_chat import OllamaChat

    return OllamaChat()


@observe(as_type="generation", capture_input=False, capture_output=False)
def stream_chat(provider: ChatProvider, request: ChatRequest) -> Iterator[ChatEvent]:
    langfuse = get_client()
    purpose = request.prompt_version.rsplit("-v", 1)[0]
    langfuse.update_current_generation(
        name=purpose,
        model=request.model.id,
        version=request.prompt_version,
        input=describe_request(request),
        metadata={"prompt_version": request.prompt_version},
    )
    parts: list[str] = []
    first_token_at = None
    outcome: dict[str, Any] = {"level": "WARNING", "status_message": "The reply was stopped."}

    try:
        for event in provider.stream(request):
            if isinstance(event, TextDelta):
                if first_token_at is None:
                    first_token_at = datetime.now(UTC)
                    langfuse.update_current_generation(completion_start_time=first_token_at)
                parts.append(event.text)
            else:
                outcome = describe_finish(request.model, event, first_token_at)
            yield event
    except Exception as error:
        outcome = {"level": "ERROR", "status_message": str(error)}
        raise
    finally:
        langfuse.update_current_generation(output="".join(parts), **outcome)


def describe_request(request: ChatRequest) -> list[dict[str, str]]:
    system = {"role": "system", "content": request.instructions}
    messages = [{"role": message.role, "content": message.content} for message in request.messages]
    return [system, *messages]


def describe_finish(model: ChatModel, finished: ChatFinished, first_token_at: datetime | None) -> dict[str, Any]:
    cost = model.cost(finished.input_tokens, finished.output_tokens)
    outcome: dict[str, Any] = {
        "usage_details": {"input": finished.input_tokens, "output": finished.output_tokens},
        "cost_details": {"total": float(cost)},
        "metadata": {"output_tokens_per_second": output_speed(finished.output_tokens, first_token_at)},
    }
    if finished.hit_output_limit:
        outcome["level"] = "WARNING"
        outcome["status_message"] = "The reply hit the output limit."
    return outcome


def output_speed(output_tokens: int, first_token_at: datetime | None) -> float | None:
    if first_token_at is None:
        return None
    seconds = (datetime.now(UTC) - first_token_at).total_seconds()
    if seconds <= 0:
        return None
    return round(output_tokens / seconds, 1)
