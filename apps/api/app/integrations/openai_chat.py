import asyncio
from collections.abc import AsyncGenerator

from httpx import TimeoutException, TransportError
from openai import APIConnectionError, APIError, APIStatusError, APITimeoutError, AsyncOpenAI
from openai.types.responses import ResponseInputParam

from app.core.chat_models import GPT_SOL_MODEL
from app.integrations.chat_provider import (
    PROVIDER_TIMEOUT_SECONDS, ProviderEvent, ProviderFinished, ProviderRequest, TextDelta,
    http_failure, reported_usage,
)


class OpenAIChatProvider:
    def __init__(self, client: AsyncOpenAI, *, timeout_seconds: float = PROVIDER_TIMEOUT_SECONDS) -> None:
        self.client = client.with_options(max_retries=0, timeout=timeout_seconds)
        self.timeout_seconds = timeout_seconds

    async def stream(self, request: ProviderRequest) -> AsyncGenerator[ProviderEvent, None]:
        messages: ResponseInputParam = [
            {"role": message.role, "content": message.content} for message in request.messages
        ]
        deadline = asyncio.get_running_loop().time() + self.timeout_seconds
        try:
            async with asyncio.timeout_at(deadline):
                stream = await self.client.responses.create(
                    model=request.model_id, instructions=request.instructions, input=messages,
                    max_output_tokens=request.max_output_tokens, store=False, truncation="disabled",
                    reasoning={"effort": "low" if request.model_id == GPT_SOL_MODEL.id else "none"}, stream=True,
                    service_tier="default",
                    prompt_cache_options={"mode": "explicit"},
                )
            async with stream:
                while True:
                    async with asyncio.timeout_at(deadline):
                        event = await anext(stream, None)
                    if event is None:
                        finished = ProviderFinished("interrupted")
                        break
                    if event.type in ("response.output_text.delta", "response.refusal.delta"):
                        yield TextDelta(event.delta)
                    elif event.type in ("response.completed", "response.incomplete", "response.failed"):
                        usage = event.response.usage
                        reported = reported_usage(usage.input_tokens, usage.output_tokens) if usage else None
                        model = getattr(event.response, "model", None)
                        if event.type == "response.completed":
                            finished = ProviderFinished("completed", reported, model)
                        elif (
                            event.type == "response.incomplete" and event.response.incomplete_details
                            and event.response.incomplete_details.reason == "max_output_tokens"
                        ):
                            finished = ProviderFinished("output_limit", reported, model)
                        else:
                            finished = ProviderFinished("failed", reported, model)
                        break
                    elif event.type == "error":
                        finished = ProviderFinished("failed")
                        break
        except (TimeoutError, APITimeoutError, TimeoutException):
            finished = ProviderFinished("timed_out")
        except APIStatusError as error:
            finished = ProviderFinished(http_failure(error.status_code))
        except APIConnectionError:
            finished = ProviderFinished("unavailable")
        except TransportError:
            finished = ProviderFinished("interrupted")
        except (APIError, ValueError):
            finished = ProviderFinished("failed")
        yield finished
