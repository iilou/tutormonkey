from types import SimpleNamespace

import pytest
from pydantic import SecretStr, ValidationError

from app.core.ai.chat import anthropic_chat, openai_chat
from app.core.ai.embeddings.base import get_embedder
from app.core.ai.embeddings.ollama import OllamaEmbedder
from app.core.ai.embeddings.voyage import VoyageEmbedder
from app.core.ai.rerankers.base import get_reranker
from app.core.ai.rerankers.ollama import OllamaReranker
from app.core.ai.rerankers.voyage import VoyageReranker
from app.core.config import Settings


def test_voyage_is_the_default_embedder_and_reranker(test_settings):
    assert isinstance(get_embedder(), VoyageEmbedder)
    assert isinstance(get_reranker(), VoyageReranker)


def test_ollama_can_be_chosen_outside_production(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "embedding_provider", "ollama")
    monkeypatch.setattr(test_settings, "rerank_provider", "ollama")

    assert isinstance(get_embedder(), OllamaEmbedder)
    assert isinstance(get_reranker(), OllamaReranker)


@pytest.mark.parametrize("setting", ["embedding_provider", "rerank_provider"])
def test_ollama_is_refused_in_production(setting):
    with pytest.raises(ValidationError):
        Settings(environment="production", **{setting: "ollama"})


def test_sdk_clients_are_built_once(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openai_api_key", SecretStr("key"))
    monkeypatch.setattr(test_settings, "anthropic_api_key", SecretStr("key"))
    openai_chat.get_client.cache_clear()
    anthropic_chat.get_client.cache_clear()

    assert openai_chat.OpenAIChat().client is openai_chat.OpenAIChat().client
    assert anthropic_chat.AnthropicChat().client is anthropic_chat.AnthropicChat().client

    openai_chat.get_client.cache_clear()
    anthropic_chat.get_client.cache_clear()


def test_ollama_embeds_documents_a_few_at_a_time_and_keeps_their_order():
    embedder = OllamaEmbedder()
    sizes = []

    def embed(input: list[str], **options) -> SimpleNamespace:
        sizes.append(len(input))
        return SimpleNamespace(embeddings=[[float(text)] for text in input])

    embedder.client = SimpleNamespace(embed=embed)

    embeddings = embedder.embed_documents([str(number) for number in range(9)])

    assert embeddings.vectors == [[float(number)] for number in range(9)]
    assert sizes == [4, 4, 1]
