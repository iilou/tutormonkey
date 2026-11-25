import asyncio
from collections.abc import AsyncGenerator

from httpx import TimeoutException, TransportError
from openai import APIConnectionError, APIError, APIStatusError, APITimeoutError, AsyncOpenAI
from openai.types.chat import ChatCompletionMessageParam

from app.integrations.chat_provider import (
    PROVIDER_TIMEOUT_SECONDS, FinishReason, ProviderEvent, ProviderFinished, ProviderRequest,
    ProviderUsage, TextDelta, http_failure, reported_usage,
)


class DeepSeekChatProvider:
    def __init__(self, client: AsyncOpenAI, *, timeout_seconds: float = PROVIDER_TIMEOUT_SECONDS) -> None:
        self.client = client.with_options(max_retries=0, timeout=timeout_seconds)
        self.timeout_seconds = timeout_seconds

    async def stream(self, request: ProviderRequest) -> AsyncGenerator[ProviderEvent, None]:
        messages: list[ChatCompletionMessageParam] = [{"role": "system", "content": request.instructions}]
        messages.extend({"role": message.role, "content": message.content} for message in request.messages)
        deadline = asyncio.get_running_loop().time() + self.timeout_seconds
        reason: FinishReason = "interrupted"
        usage: ProviderUsage | None = None
        model: str | None = None
        try:
            async with asyncio.timeout_at(deadline):
                stream = await self.client.chat.completions.create(
                    model=request.model_id, messages=messages, max_tokens=request.max_output_tokens,
                    stream=True, stream_options={"include_usage": True},
                    extra_body={"thinking": {"type": "disabled"}},
                )
            async with stream:
                while True:
                    async with asyncio.timeout_at(deadline):
                        chunk = await anext(stream, None)
                    if chunk is None:
                        break
                    model = chunk.model or model
                    for choice in chunk.choices:
                        if choice.delta.content:
                            yield TextDelta(choice.delta.content)
                        if choice.finish_reason is not None:
                            reason = {
                                "stop": "completed", "length": "output_limit",
                            }.get(choice.finish_reason, "failed")
                    if chunk.usage is not None:
                        usage = reported_usage(chunk.usage.prompt_tokens, chunk.usage.completion_tokens)
                        if reason != "interrupted":
                            break
        except (TimeoutError, APITimeoutError, TimeoutException):
            reason = "timed_out"
        except APIStatusError as error:
            reason = http_failure(error.status_code)
        except APIConnectionError:
            reason = "unavailable"
        except TransportError:
            reason = "interrupted"
        except (APIError, ValueError):
            reason = "failed"
        yield ProviderFinished(reason, usage, model)
