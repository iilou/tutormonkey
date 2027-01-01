from base64 import b64encode
from collections.abc import Iterator
from functools import cache

import openai

from app.core.ai.chat.base import (
    BUSY_MESSAGE,
    FAILED_MESSAGE,
    PICTURE_TYPE,
    TIMEOUT_MESSAGE,
    TIMEOUT_SECONDS,
    UNAVAILABLE_MESSAGE,
    ChatEvent,
    ChatFinished,
    ChatProviderError,
    ChatRequest,
    PromptMessage,
    TextDelta,
)
from app.core.config import settings


class OpenAIChat:
    def __init__(self) -> None:
        self.client = get_client()

    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]:
        messages = [{"role": message.role, "content": build_content(message)} for message in request.messages]
        reasoning_effort = "low" if request.model.thinking else "none"
        output_options = {}
        if request.output_schema is not None:
            output_options["text"] = {
                "format": {"type": "json_schema", "name": "reply", "schema": request.output_schema, "strict": True}
            }

        try:
            stream = self.client.responses.create(
                model=request.model.id,
                instructions=request.instructions,
                input=messages,
                max_output_tokens=request.model.max_output_tokens,
                reasoning={"effort": reasoning_effort},
                store=False,
                truncation="disabled",
                service_tier="default",
                prompt_cache_options={"mode": "explicit"},
                stream=True,
                timeout=request.timeout_seconds,
                **output_options,
            )
            with stream:
                for event in stream:
                    if event.type in ("response.output_text.delta", "response.refusal.delta"):
                        yield TextDelta(event.delta)

                    elif event.type == "response.completed":
                        yield finished(event.response, hit_output_limit=False)
                        return

                    elif event.type == "response.incomplete":
                        details = event.response.incomplete_details
                        if details is None or details.reason != "max_output_tokens":
                            raise ChatProviderError(FAILED_MESSAGE)
                        yield finished(event.response, hit_output_limit=True)
                        return

                    elif event.type in ("response.failed", "error"):
                        raise ChatProviderError(FAILED_MESSAGE)

        except openai.RateLimitError:
            raise ChatProviderError(BUSY_MESSAGE) from None
        except openai.APITimeoutError:
            raise ChatProviderError(TIMEOUT_MESSAGE) from None
        except openai.APIError:
            raise ChatProviderError(UNAVAILABLE_MESSAGE) from None

        raise ChatProviderError(FAILED_MESSAGE)


def build_content(message: PromptMessage) -> str | list[dict[str, str]]:
    if message.picture is None:
        return message.content
    picture = f"data:{PICTURE_TYPE};base64,{b64encode(message.picture).decode()}"
    return [
        {"type": "input_text", "text": message.content},
        {"type": "input_image", "image_url": picture, "detail": "high"},
    ]


@cache
def get_client() -> openai.OpenAI:
    api_key = settings.openai_api_key.get_secret_value() if settings.openai_api_key else None
    return openai.OpenAI(api_key=api_key, max_retries=0, timeout=TIMEOUT_SECONDS)


def finished(response, hit_output_limit: bool) -> ChatFinished:
    usage = response.usage
    if usage is None:
        return ChatFinished(input_tokens=0, output_tokens=0, hit_output_limit=hit_output_limit)
    return ChatFinished(
        input_tokens=usage.input_tokens,
        output_tokens=usage.output_tokens,
        hit_output_limit=hit_output_limit,
    )
