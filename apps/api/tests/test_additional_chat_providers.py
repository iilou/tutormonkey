import asyncio
import json
from contextlib import aclosing, asynccontextmanager

import httpx
import pytest
from anthropic import AsyncAnthropic
from ollama import AsyncClient as OllamaClient
from openai import AsyncOpenAI

from app.core.chat_models import ANTHROPIC_CHAT_MODEL, DEEPSEEK_CHAT_MODEL, OLLAMA_CHAT_MODEL
from app.core.config import Settings
from app.integrations import chat_clients
from app.integrations.anthropic_chat import AnthropicChatProvider
from app.integrations.chat_provider import PromptMessage, ProviderFinished, ProviderRequest, ProviderUsage, TextDelta
from app.integrations.deepseek_chat import DeepSeekChatProvider
from app.integrations.ollama_chat import OllamaChatProvider


def prompt(model):
    return ProviderRequest(model.id, "Tutor instructions", (PromptMessage("user", "Question"),), model.max_output_tokens)


def sse(*events) -> bytes:
    return "".join(
        f"event: {event['type']}\ndata: {json.dumps(event)}\n\n" if "type" in event
        else f"data: {json.dumps(event)}\n\n"
        for event in events
    ).encode()


def deepseek_chunk(*, content=None, finish=None, usage=None, choices=True):
    return {
        "id": "fixture", "model": "deepseek-flash-resolved", "object": "chat.completion.chunk", "created": 1,
        "choices": [{"index": 0, "delta": {"content": content}, "finish_reason": finish}] if choices else [],
        "usage": usage,
    }


def ollama_chunk(content="", *, done=False):
    return {"model": OLLAMA_CHAT_MODEL.id, "message": {"role": "assistant", "content": content}, "done": done}


CLAUDE_START = {
    "type": "message_start", "message": {"id": "fixture", "type": "message", "role": "assistant",
        "model": "claude-haiku-5-5-resolved", "content": [],
        "usage": {"input_tokens": 8, "cache_creation_input_tokens": 2, "cache_read_input_tokens": 3, "output_tokens": 0}},
}
CLAUDE_TEXT = {
    "type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "First"},
}


@asynccontextmanager
async def adapter(provider, transport, *, timeout=3):
    if provider == "ollama":
        async with OllamaClient(host="http://127.0.0.1:11434", transport=transport) as sdk:
            yield OllamaChatProvider(sdk, timeout_seconds=timeout)
    elif provider == "deepseek":
        async with AsyncOpenAI(api_key="fixture", base_url="https://api.deepseek.com",
                               http_client=httpx.AsyncClient(transport=transport)) as sdk:
            yield DeepSeekChatProvider(sdk, timeout_seconds=timeout)
    else:
        async with AsyncAnthropic(api_key="fixture", base_url="https://api.anthropic.com",
                                  http_client=httpx.AsyncClient(transport=transport)) as sdk:
            yield AnthropicChatProvider(sdk, timeout_seconds=timeout)


@pytest.mark.anyio
@pytest.mark.parametrize("separate_usage", [False, True])
async def test_deepseek_text_usage_and_finish_reason(separate_usage) -> None:
    usage = {"prompt_tokens": 12, "completion_tokens": 3, "total_tokens": 15}

    def respond(request):
        assert request.url.path == "/chat/completions"
        body = json.loads(request.content)
        assert body["messages"][0] == {"role": "system", "content": "Tutor instructions"}
        assert body["thinking"] == {"type": "disabled"}
        assert body["stream_options"] == {"include_usage": True}
        assert body["max_tokens"] == 1024
        chunks = [deepseek_chunk(content="First")]
        if separate_usage:
            chunks += [deepseek_chunk(finish="length"), deepseek_chunk(usage=usage, choices=False)]
        else:
            chunks += [deepseek_chunk(finish="length", usage=usage)]
        return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=sse(*chunks))

    async with adapter("deepseek", httpx.MockTransport(respond)) as provider:
        actual = [event async for event in provider.stream(prompt(DEEPSEEK_CHAT_MODEL))]
    assert actual == [TextDelta("First"), ProviderFinished("output_limit", ProviderUsage(12, 3), "deepseek-flash-resolved")]


@pytest.mark.anyio
async def test_anthropic_uses_cumulative_usage_and_includes_cache_input() -> None:
    def respond(request):
        assert request.url.path == "/v1/messages"
        body = json.loads(request.content)
        assert body["system"] == "Tutor instructions"
        assert body["thinking"] == {"type": "disabled"}
        assert body["max_tokens"] == 1024
        return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=sse(
            CLAUDE_START, CLAUDE_TEXT,
            {"type": "message_delta", "delta": {"stop_reason": None}, "usage": {"output_tokens": 1}},
            {"type": "message_delta", "delta": {"stop_reason": "end_turn"}, "usage": {"output_tokens": 7, "input_tokens": 10}},
            {"type": "message_stop"},
        ))

    async with adapter("anthropic", httpx.MockTransport(respond)) as provider:
        actual = [event async for event in provider.stream(prompt(ANTHROPIC_CHAT_MODEL))]
    assert actual == [
        TextDelta("First"), ProviderFinished("completed", ProviderUsage(15, 7), "claude-haiku-5-5-resolved"),
    ]


@pytest.mark.anyio
async def test_claude_overload_inside_a_stream_preserves_partial_text() -> None:
    transport = httpx.MockTransport(lambda _: httpx.Response(
        200, headers={"Content-Type": "text/event-stream"}, content=sse(
            CLAUDE_START, CLAUDE_TEXT,
            {"type": "error", "error": {"type": "overloaded_error", "message": "Private provider details"}},
        ),
    ))
    async with adapter("anthropic", transport) as provider:
        actual = [event async for event in provider.stream(prompt(ANTHROPIC_CHAT_MODEL))]
    assert actual == [TextDelta("First"), ProviderFinished("unavailable", model_id="claude-haiku-5-5-resolved")]


@pytest.mark.anyio
async def test_ollama_bounds_context_and_reports_final_counts() -> None:
    def respond(request):
        assert request.url.path == "/api/chat"
        body = json.loads(request.content)
        assert body["model"] == OLLAMA_CHAT_MODEL.id
        assert body["stream"] is True
        assert body["think"] is False
        assert body["options"] == {"num_ctx": 9216, "num_predict": 1024}
        output = [ollama_chunk("First"), {**ollama_chunk(done=True),
            "done_reason": "stop", "prompt_eval_count": 12, "eval_count": 3}]
        return httpx.Response(200, content="\n".join(map(json.dumps, output)))

    async with adapter("ollama", httpx.MockTransport(respond)) as provider:
        actual = [event async for event in provider.stream(prompt(OLLAMA_CHAT_MODEL))]
    assert actual == [TextDelta("First"), ProviderFinished("completed", ProviderUsage(12, 3), OLLAMA_CHAT_MODEL.id)]


@pytest.mark.anyio
@pytest.mark.parametrize(("model", "status", "reason"), [
    (DEEPSEEK_CHAT_MODEL, 429, "rate_limited"),
    (ANTHROPIC_CHAT_MODEL, 529, "unavailable"),
    (OLLAMA_CHAT_MODEL, 404, "unavailable"),
])
async def test_provider_errors_are_normalized_without_retry(model, status, reason) -> None:
    attempts = 0

    def fail(_):
        nonlocal attempts
        attempts += 1
        return httpx.Response(status, json={"error": {"message": "Private provider details"}})

    async with adapter(model.provider, httpx.MockTransport(fail)) as provider:
        assert [event async for event in provider.stream(prompt(model))] == [ProviderFinished(reason)]
    assert attempts == 1


class PausedStream(httpx.AsyncByteStream):
    def __init__(self, first: bytes) -> None:
        self.first = first
        self.waiting = asyncio.Event()
        self.closed = False

    async def __aiter__(self):
        yield self.first
        self.waiting.set()
        await asyncio.Event().wait()

    async def aclose(self):
        self.closed = True


@pytest.mark.anyio
@pytest.mark.parametrize(("model", "first"), [
    (DEEPSEEK_CHAT_MODEL, sse(deepseek_chunk(content="First"))),
    (ANTHROPIC_CHAT_MODEL, sse(CLAUDE_START, CLAUDE_TEXT)),
    (OLLAMA_CHAT_MODEL, (json.dumps(ollama_chunk("First")) + "\n").encode()),
])
@pytest.mark.parametrize("cancel", [True, False])
async def test_timeout_and_cancellation_close_upstream(model, first, cancel) -> None:
    stream = PausedStream(first)
    transport = httpx.MockTransport(lambda _: httpx.Response(200, stream=stream))
    async with adapter(model.provider, transport, timeout=3 if cancel else 0.1) as provider:
        async with aclosing(provider.stream(prompt(model))) as events:
            assert await anext(events) == TextDelta("First")
            task = asyncio.create_task(anext(events))
            await asyncio.wait_for(stream.waiting.wait(), timeout=1)
            if cancel:
                task.cancel()
                with pytest.raises(asyncio.CancelledError):
                    await task
            else:
                assert (await task).reason == "timed_out"
            assert stream.closed


@pytest.mark.anyio
async def test_local_provider_requires_dev_opt_in_and_an_installed_model(monkeypatch) -> None:
    requests = []
    installed = []
    monkeypatch.setenv("OLLAMA_API_KEY", "must-not-be-forwarded")
    monkeypatch.setenv("OLLAMA_HOST", "https://not-the-local-server.example")

    def list_models(request):
        assert request.url == "http://127.0.0.1:11434/api/tags"
        assert "authorization" not in request.headers
        requests.append(request)
        return httpx.Response(200, json={"models": installed})

    monkeypatch.setattr(chat_clients, "OllamaClient",
                        lambda **options: OllamaClient(transport=httpx.MockTransport(list_models), **options))
    async with chat_clients.configured_chat_providers(Settings(chat_enable_ollama=True)) as providers:
        assert providers == {}
    assert not requests
    settings = Settings(chat_enable_ollama=True, app_environment="development")
    async with chat_clients.configured_chat_providers(settings) as providers:
        assert providers == {}
    installed.append({"model": OLLAMA_CHAT_MODEL.id})
    async with chat_clients.configured_chat_providers(settings) as providers:
        assert set(providers) == {"ollama"}
    assert len(requests) == 2
