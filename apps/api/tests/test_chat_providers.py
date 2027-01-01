from dataclasses import replace
from decimal import Decimal
from types import SimpleNamespace
from typing import get_args

import pytest
from pydantic import SecretStr

from app.core.ai.chat import anthropic_chat, openai_chat
from app.core.ai.chat.anthropic_chat import AnthropicChat
from app.core.ai.chat.base import ChatRequest, PromptMessage, get_chat_provider
from app.core.ai.chat.models import CHAT_MODELS, ChatModel, available_chat_models
from app.core.ai.chat.ollama_chat import OllamaChat
from app.core.ai.chat.openai_chat import OpenAIChat
from app.core.ai.chat.providers import PROVIDERS, Provider


def test_every_provider_has_a_registry_entry():
    assert set(PROVIDERS) == set(get_args(Provider))


@pytest.mark.parametrize(
    ("provider", "adapter"),
    [("openai", OpenAIChat), ("anthropic", AnthropicChat), ("ollama", OllamaChat)],
)
def test_each_model_gets_its_providers_adapter(provider, adapter, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openai_api_key", SecretStr("key"))
    monkeypatch.setattr(test_settings, "anthropic_api_key", SecretStr("key"))
    openai_chat.get_client.cache_clear()
    anthropic_chat.get_client.cache_clear()
    model = next(model for model in CHAT_MODELS if model.provider == provider)

    chat_provider = get_chat_provider(model)

    openai_chat.get_client.cache_clear()
    anthropic_chat.get_client.cache_clear()
    assert isinstance(chat_provider, adapter)


def test_only_ollama_models_are_local():
    local_providers = {model.provider for model in CHAT_MODELS if model.is_local}

    assert local_providers == {"ollama"}


def test_hosted_models_need_their_key_and_a_spending_cap(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openai_api_key", SecretStr("sk-test"))
    monkeypatch.setattr(test_settings, "anthropic_api_key", None)
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(1))
    with_cap = {model.provider for model in available_chat_models()}
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(0))
    without_cap = {model.provider for model in available_chat_models()}

    assert with_cap == {"openai", "ollama"}
    assert without_cap == {"ollama"}


def test_local_models_are_hidden_in_production(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "environment", "production")
    monkeypatch.setattr(test_settings, "openai_api_key", SecretStr("sk-test"))
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", Decimal(1))

    providers = {model.provider for model in available_chat_models()}

    assert providers == {"openai"}


SCHEMA = {"type": "object", "properties": {}, "required": [], "additionalProperties": False}


class FakeStream(list):
    def __enter__(self):
        return self

    def __exit__(self, *error):
        return None


def anthropic_events() -> FakeStream:
    usage = SimpleNamespace(input_tokens=1, cache_creation_input_tokens=0, cache_read_input_tokens=0)
    return FakeStream(
        [
            SimpleNamespace(type="message_start", message=SimpleNamespace(usage=usage)),
            SimpleNamespace(
                type="message_delta",
                delta=SimpleNamespace(stop_reason="end_turn"),
                usage=SimpleNamespace(output_tokens=1),
            ),
            SimpleNamespace(type="message_stop"),
        ]
    )


def openai_events() -> FakeStream:
    response = SimpleNamespace(usage=SimpleNamespace(input_tokens=1, output_tokens=1))
    return FakeStream([SimpleNamespace(type="response.completed", response=response)])


def ollama_events() -> FakeStream:
    return FakeStream(
        [
            SimpleNamespace(
                message=SimpleNamespace(content="{}"),
                done=True,
                done_reason="stop",
                prompt_eval_count=1,
                eval_count=1,
            )
        ]
    )


@pytest.fixture
def send(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openai_api_key", SecretStr("key"))
    monkeypatch.setattr(test_settings, "anthropic_api_key", SecretStr("key"))

    def send_request(
        provider: str, output_schema: dict | None, model: ChatModel | None = None, picture: bytes | None = None
    ) -> dict:
        sent = {}

        def record(events):
            def create(**arguments):
                sent.update(arguments)
                return events()

            return create

        clients = {
            "anthropic": SimpleNamespace(messages=SimpleNamespace(create=record(anthropic_events))),
            "openai": SimpleNamespace(responses=SimpleNamespace(create=record(openai_events))),
            "ollama": SimpleNamespace(chat=record(ollama_events)),
        }
        if model is None:
            model = next(model for model in CHAT_MODELS if model.provider == provider)
        adapter = PROVIDERS[provider].create()
        adapter.client = clients[provider]
        request = ChatRequest(
            model=model,
            instructions="Reply.",
            messages=[PromptMessage("user", "Hi", picture)],
            prompt_version="test-v1",
            output_schema=output_schema,
        )
        list(adapter.stream(request))
        return sent

    yield send_request
    openai_chat.get_client.cache_clear()
    anthropic_chat.get_client.cache_clear()


@pytest.mark.parametrize(
    ("model_id", "thinking_type"),
    [("claude-haiku-5-5", "disabled"), ("claude-sonnet-5-5", "between_tools")],
)
@pytest.mark.parametrize("thinking", [False, True])
def test_each_claude_model_gets_a_thinking_type_it_accepts(send, model_id, thinking_type, thinking):
    model = next(model for model in CHAT_MODELS if model.id == model_id)

    sent = send("anthropic", SCHEMA, replace(model, thinking=thinking))

    assert sent["model"] == model_id
    assert sent["extra_body"] == {"thinking": {"type": thinking_type}}


def test_anthropic_receives_the_output_schema(send):
    sent = send("anthropic", SCHEMA)

    assert sent["output_config"] == {"format": {"type": "json_schema", "schema": SCHEMA}}


def test_openai_receives_the_output_schema(send):
    sent = send("openai", SCHEMA)

    assert sent["text"] == {"format": {"type": "json_schema", "name": "reply", "schema": SCHEMA, "strict": True}}


def test_ollama_receives_the_output_schema(send):
    sent = send("ollama", SCHEMA)

    assert sent["format"] == SCHEMA


@pytest.mark.parametrize("provider", ["anthropic", "openai", "ollama"])
def test_plain_requests_send_no_schema(send, provider):
    sent = send(provider, None)

    assert sent["model"]
    assert not {"output_config", "text", "format"} & set(sent)


def test_a_picture_is_sent_next_to_the_text(send):
    openai_message = send("openai", None, picture=b"jpeg")["input"][0]
    anthropic_message = send("anthropic", None, picture=b"jpeg")["messages"][0]

    assert openai_message["content"] == [
        {"type": "input_text", "text": "Hi"},
        {"type": "input_image", "image_url": "data:image/jpeg;base64,anBlZw==", "detail": "high"},
    ]
    assert anthropic_message["content"] == [
        {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": "anBlZw=="}},
        {"type": "text", "text": "Hi"},
    ]


def test_only_providers_that_can_send_pictures_have_models_that_read_them():
    assert {model.provider for model in CHAT_MODELS if model.reads_images} == {"openai", "anthropic"}
