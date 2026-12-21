from decimal import Decimal
from typing import get_args

import pytest
from pydantic import SecretStr

from app.core.ai.chat import anthropic_chat, openai_chat
from app.core.ai.chat.anthropic_chat import AnthropicChat
from app.core.ai.chat.base import get_chat_provider
from app.core.ai.chat.models import CHAT_MODELS, available_chat_models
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
