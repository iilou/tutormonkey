from collections.abc import Callable
from dataclasses import dataclass

from app.core.ai.chat.base import ChatProvider, get_chat_provider
from app.core.ai.chat.models import ChatModel, find_cheapest_image_model
from app.core.ai.embeddings.base import Embedder, get_embedder


@dataclass(frozen=True)
class IndexingAi:
    embedder: Embedder
    image_model: ChatModel | None
    provider_for: Callable[[ChatModel], ChatProvider]


def get_indexing_ai() -> IndexingAi:
    return IndexingAi(get_embedder(), find_cheapest_image_model(), get_chat_provider)
