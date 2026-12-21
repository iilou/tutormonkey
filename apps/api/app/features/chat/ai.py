from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends

from app.core.ai.chat.base import ChatProvider, get_chat_provider
from app.core.ai.chat.models import ChatModel
from app.features.chat.retrieval import RetrievalModels, get_retrieval_models


@dataclass(frozen=True)
class ChatAi:
    provider_for: Callable[[ChatModel], ChatProvider]
    retrieval: RetrievalModels


def get_chat_ai() -> ChatAi:
    return ChatAi(provider_for=get_chat_provider, retrieval=get_retrieval_models())


ChatAiDependency = Annotated[ChatAi, Depends(get_chat_ai)]
