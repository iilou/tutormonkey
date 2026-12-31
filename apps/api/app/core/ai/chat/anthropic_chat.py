from base64 import b64encode
from collections.abc import Iterator
from functools import cache

import anthropic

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


class AnthropicChat:
    def __init__(self) -> None:
        self.client = get_client()

    def stream(self, request: ChatRequest) -> Iterator[ChatEvent]:
        messages = [{"role": message.role, "content": build_content(message)} for message in request.messages]
        output_options = {}
        if request.output_schema is not None:
            output_options["output_config"] = {"format": {"type": "json_schema", "schema": request.output_schema}}

        input_tokens = 0
        output_tokens = 0
        stop_reason = None

        try:
            stream = self.client.messages.create(
                model=request.model.id,
                system=request.instructions,
                messages=messages,
                max_tokens=request.model.max_output_tokens,
                extra_body={"thinking": {"type": request.model.anthropic_thinking}},
                stream=True,
                timeout=request.timeout_seconds,
                **output_options,
            )
            with stream:
                for event in stream:
                    if event.type == "message_start":
                        input_tokens = count_input_tokens(event.message.usage)

                    elif event.type == "content_block_delta" and event.delta.type == "text_delta":
                        yield TextDelta(event.delta.text)

                    elif event.type == "message_delta":
                        stop_reason = event.delta.stop_reason or stop_reason
                        output_tokens = event.usage.output_tokens

                    elif event.type == "message_stop":
                        break

        except anthropic.RateLimitError:
            raise ChatProviderError(BUSY_MESSAGE) from None
        except anthropic.APITimeoutError:
            raise ChatProviderError(TIMEOUT_MESSAGE) from None
        except anthropic.APIStatusError as error:
            if error.status_code == 529:
                raise ChatProviderError(BUSY_MESSAGE) from None
            raise ChatProviderError(UNAVAILABLE_MESSAGE) from None
        except anthropic.APIError:
            raise ChatProviderError(UNAVAILABLE_MESSAGE) from None

        if stop_reason in ("end_turn", "stop_sequence"):
            yield ChatFinished(input_tokens, output_tokens)
        elif stop_reason == "max_tokens":
            yield ChatFinished(input_tokens, output_tokens, hit_output_limit=True)
        else:
            raise ChatProviderError(FAILED_MESSAGE)


def build_content(message: PromptMessage) -> str | list[dict]:
    if message.picture is None:
        return message.content
    picture = {"type": "base64", "media_type": PICTURE_TYPE, "data": b64encode(message.picture).decode()}
    return [{"type": "image", "source": picture}, {"type": "text", "text": message.content}]


@cache
def get_client() -> anthropic.Anthropic:
    api_key = settings.anthropic_api_key.get_secret_value() if settings.anthropic_api_key else None
    return anthropic.Anthropic(api_key=api_key, max_retries=0, timeout=TIMEOUT_SECONDS)


def count_input_tokens(usage) -> int:
    cache_written = usage.cache_creation_input_tokens or 0
    cache_read = usage.cache_read_input_tokens or 0
    return usage.input_tokens + cache_written + cache_read
