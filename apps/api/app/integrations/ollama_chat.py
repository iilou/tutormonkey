import asyncio
from collections.abc import AsyncGenerator
from contextlib import aclosing

from httpx import ConnectError, TimeoutException, TransportError
from ollama import AsyncClient, ResponseError

from app.core.chat_models import CHAT_MODELS, OLLAMA_CHAT_MODEL
from app.integrations.chat_provider import (
    PROVIDER_TIMEOUT_SECONDS, ProviderEvent, ProviderFinished, ProviderRequest, TextDelta,
    http_failure, reported_usage,
)


class OllamaChatProvider:
    def __init__(
        self, client: AsyncClient, *, timeout_seconds: float = PROVIDER_TIMEOUT_SECONDS,
        options: dict[str, int | float] | None = None,
    ) -> None:
        self.client = client
        self.timeout_seconds = timeout_seconds
        self.options = options or {}

    async def stream(self, request: ProviderRequest) -> AsyncGenerator[ProviderEvent, None]:
        model = CHAT_MODELS[request.model_id]
        messages = [{"role": "system", "content": request.instructions}]
        messages.extend({"role": message.role, "content": message.content} for message in request.messages)
        deadline = asyncio.get_running_loop().time() + self.timeout_seconds
        finished = ProviderFinished("interrupted")
        try:
            async with asyncio.timeout_at(deadline):
                stream = await self.client.chat(
                    model=model.id, messages=messages, stream=True,
                    think=False if model == OLLAMA_CHAT_MODEL else None,
                    options={
                        "num_predict": request.max_output_tokens,
                        "num_ctx": model.max_input_tokens + request.max_output_tokens,
                        **self.options,
                    },
                )
            async with aclosing(stream):
                while True:
                    async with asyncio.timeout_at(deadline):
                        chunk = await anext(stream, None)
                    if chunk is None:
                        break
                    if chunk.message.content:
                        yield TextDelta(chunk.message.content)
                    if chunk.done:
                        finished = ProviderFinished(
                            "output_limit" if chunk.done_reason == "length" else "completed",
                            reported_usage(chunk.prompt_eval_count, chunk.eval_count), chunk.model,
                        )
                        break
        except (TimeoutError, TimeoutException):
            finished = ProviderFinished("timed_out")
        except ResponseError as error:
            finished = ProviderFinished(http_failure(error.status_code))
        except (ConnectionError, ConnectError):
            finished = ProviderFinished("unavailable")
        except TransportError:
            finished = ProviderFinished("interrupted")
        except ValueError:
            finished = ProviderFinished("failed")
        yield finished
