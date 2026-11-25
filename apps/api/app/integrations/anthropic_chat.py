import asyncio
from collections.abc import AsyncGenerator

from anthropic import APIConnectionError, APIError, APIStatusError, APITimeoutError, AsyncAnthropic
from anthropic.types import MessageParam
from httpx import TimeoutException, TransportError

from app.core.chat_models import CLAUDE_SONNET_MODEL
from app.integrations.chat_provider import (
    PROVIDER_TIMEOUT_SECONDS, FinishReason, ProviderEvent, ProviderFinished, ProviderRequest,
    ProviderUsage, TextDelta, http_failure, reported_usage,
)


class AnthropicChatProvider:
    def __init__(self, client: AsyncAnthropic, *, timeout_seconds: float = PROVIDER_TIMEOUT_SECONDS) -> None:
        self.client = client.with_options(max_retries=0, timeout=timeout_seconds)
        self.timeout_seconds = timeout_seconds

    async def stream(self, request: ProviderRequest) -> AsyncGenerator[ProviderEvent, None]:
        messages: list[MessageParam] = [
            {"role": message.role, "content": message.content} for message in request.messages
        ]
        deadline = asyncio.get_running_loop().time() + self.timeout_seconds
        reason: FinishReason = "interrupted"
        usage: ProviderUsage | None = None
        model: str | None = None
        input_tokens: int | None = None
        cache_written = cache_read = 0
        stop_reason: str | None = None
        thinking_mode = "between_tools" if request.model_id == CLAUDE_SONNET_MODEL.id else "disabled"
        try:
            async with asyncio.timeout_at(deadline):
                stream = await self.client.messages.create(
                    model=request.model_id, system=request.instructions, messages=messages,
                    max_tokens=request.max_output_tokens, stream=True,
                    extra_body={"thinking": {"type": thinking_mode}},
                )
            async with stream:
                while True:
                    async with asyncio.timeout_at(deadline):
                        event = await anext(stream, None)
                    if event is None:
                        break
                    if event.type == "message_start":
                        model = event.message.model
                        initial = event.message.usage
                        input_tokens = initial.input_tokens
                        cache_written = initial.cache_creation_input_tokens or 0
                        cache_read = initial.cache_read_input_tokens or 0
                    elif event.type == "content_block_delta" and event.delta.type == "text_delta":
                        yield TextDelta(event.delta.text)
                    elif event.type == "message_delta":
                        counts = event.usage
                        stop_reason = event.delta.stop_reason or stop_reason
                        if counts.input_tokens is not None:
                            input_tokens = counts.input_tokens
                        if counts.cache_creation_input_tokens is not None:
                            cache_written = counts.cache_creation_input_tokens
                        if counts.cache_read_input_tokens is not None:
                            cache_read = counts.cache_read_input_tokens
                        if input_tokens is not None and stop_reason is not None:
                            usage = reported_usage(input_tokens + cache_written + cache_read, counts.output_tokens)
                    elif event.type == "message_stop":
                        reason = {
                            "end_turn": "completed", "stop_sequence": "completed", "max_tokens": "output_limit",
                        }.get(stop_reason, "failed")
                        break
        except (TimeoutError, APITimeoutError, TimeoutException):
            reason = "timed_out"
        except APIStatusError as error:
            reason = http_failure(error.status_code)
            body = error.body.get("error") if isinstance(error.body, dict) else None
            if isinstance(body, dict):
                if body.get("type") == "overloaded_error":
                    reason = "unavailable"
                elif body.get("type") == "rate_limit_error":
                    reason = "rate_limited"
        except APIConnectionError:
            reason = "unavailable"
        except TransportError:
            reason = "interrupted"
        except (APIError, ValueError):
            reason = "failed"
        yield ProviderFinished(reason, usage, model)
