import asyncio
import json
from contextlib import aclosing

import httpx
import pytest
from openai import AsyncOpenAI

from app.core.chat_models import DEFAULT_CHAT_MODEL, GPT_SOL_MODEL, GPT_TERRA_MODEL, ChatModel
from app.integrations.chat_provider import ChatProvider, ProviderFinished, ProviderRequest, ProviderUsage, TextDelta
from app.integrations.openai_chat import OpenAIChatProvider
from app.schemas.chat_prompt import ChatPromptInput
from app.services.chat_prompt import build_prompt


def prompt(model: ChatModel = DEFAULT_CHAT_MODEL) -> ProviderRequest:
    return build_prompt(ChatPromptInput(question="Explain"), [], file_type="pdf", file_size=1, model=model).request


def sse(*events: dict) -> bytes:
    return "".join(f"data: {json.dumps(event)}\n\n" for event in events).encode()


@pytest.mark.anyio
@pytest.mark.parametrize(("event_type", "reason", "model", "effort"), [
    ("response.completed", "completed", DEFAULT_CHAT_MODEL, "none"),
    ("response.incomplete", "output_limit", GPT_SOL_MODEL, "low"),
    ("response.failed", "failed", GPT_TERRA_MODEL, "none"),
])
async def test_adapter_streams_text_and_terminal_usage(event_type: str, reason: str, model: ChatModel, effort: str) -> None:
    request = prompt(model)

    def respond(outbound: httpx.Request) -> httpx.Response:
        assert outbound.url.path == "/v1/responses"
        assert outbound.headers["Authorization"] == "Bearer fixture-key"
        body = json.loads(outbound.content)
        assert body["model"] == request.model_id
        assert body["instructions"] == request.instructions
        assert body["input"] == [{"role": "user", "content": request.messages[0].content}]
        assert body["max_output_tokens"] == request.max_output_tokens
        assert body["store"] is False
        assert body["stream"] is True
        assert body["truncation"] == "disabled"
        assert body["reasoning"] == {"effort": effort}
        assert body["service_tier"] == "default"
        assert body["prompt_cache_options"] == {"mode": "explicit"}
        return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=sse(
            {"type": "response.output_text.delta", "delta": "A partial explanation"},
            {"type": event_type, "response": {
                "usage": {"input_tokens": 28, "output_tokens": 6},
                "incomplete_details": {"reason": "max_output_tokens"},
            }},
        ))

    async with AsyncOpenAI(api_key="fixture-key", http_client=httpx.AsyncClient(
        transport=httpx.MockTransport(respond),
    )) as client:
        provider: ChatProvider = OpenAIChatProvider(client)
        assert [event async for event in provider.stream(request)] == [
            TextDelta("A partial explanation"), ProviderFinished(reason, ProviderUsage(28, 6)),
        ]


@pytest.mark.anyio
async def test_provider_error_is_safe_and_not_retried() -> None:
    requests = 0

    def fail(_: httpx.Request) -> httpx.Response:
        nonlocal requests
        requests += 1
        return httpx.Response(503, json={"error": {"message": "Private provider details"}})

    async with AsyncOpenAI(api_key="fixture-key", http_client=httpx.AsyncClient(
        transport=httpx.MockTransport(fail),
    )) as client:
        assert [event async for event in OpenAIChatProvider(client).stream(prompt())] == [
            ProviderFinished("unavailable"),
        ]
    assert requests == 1


@pytest.mark.anyio
async def test_eof_without_terminal_event_preserves_partial_output() -> None:
    transport = httpx.MockTransport(lambda _: httpx.Response(
        200, content=sse({"type": "response.output_text.delta", "delta": "Partial"}),
    ))
    async with AsyncOpenAI(api_key="fixture-key", http_client=httpx.AsyncClient(transport=transport)) as client:
        assert [event async for event in OpenAIChatProvider(client).stream(prompt())] == [
            TextDelta("Partial"), ProviderFinished("interrupted"),
        ]


class PausedStream(httpx.AsyncByteStream):
    def __init__(self) -> None:
        self.waiting = asyncio.Event()
        self.closed = False

    async def __aiter__(self):
        yield sse({"type": "response.output_text.delta", "delta": "First"})
        self.waiting.set()
        await asyncio.Event().wait()

    async def aclose(self) -> None:
        self.closed = True


@pytest.mark.anyio
@pytest.mark.parametrize("cancel", [True, False])
async def test_cancellation_and_timeout_close_upstream(cancel: bool) -> None:
    stream = PausedStream()
    transport = httpx.MockTransport(lambda _: httpx.Response(200, stream=stream))
    async with AsyncOpenAI(api_key="fixture-key", http_client=httpx.AsyncClient(transport=transport)) as client:
        provider = OpenAIChatProvider(client, timeout_seconds=10 if cancel else 0.1)
        async with aclosing(provider.stream(prompt())) as events:
            assert await anext(events) == TextDelta("First")
            task = asyncio.create_task(anext(events))
            await asyncio.wait_for(stream.waiting.wait(), timeout=1)
            if cancel:
                task.cancel()
                with pytest.raises(asyncio.CancelledError):
                    await task
            else:
                assert await task == ProviderFinished("timed_out")
            assert stream.closed


@pytest.mark.anyio
async def test_transport_failure_during_stream_preserves_partial_output() -> None:
    class BrokenStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield sse({"type": "response.output_text.delta", "delta": "Partial"})
            raise httpx.RemoteProtocolError("Private socket details")

    transport = httpx.MockTransport(lambda _: httpx.Response(200, stream=BrokenStream()))
    async with AsyncOpenAI(api_key="fixture-key", http_client=httpx.AsyncClient(transport=transport)) as client:
        assert [event async for event in OpenAIChatProvider(client).stream(prompt())] == [
            TextDelta("Partial"), ProviderFinished("interrupted"),
        ]
