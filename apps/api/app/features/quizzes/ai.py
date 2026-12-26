from collections.abc import Callable
from dataclasses import dataclass
from random import Random
from typing import Annotated

from fastapi import Depends

from app.core.ai.chat.base import ChatProvider, get_chat_provider
from app.core.ai.chat.models import ChatModel
from app.core.search.retrieval import RetrievalModels, get_retrieval_models


@dataclass(frozen=True)
class QuizAi:
    provider_for: Callable[[ChatModel], ChatProvider]
    random: Random
    retrieval: RetrievalModels


def get_quiz_ai() -> QuizAi:
    return QuizAi(provider_for=get_chat_provider, random=Random(), retrieval=get_retrieval_models())


QuizAiDependency = Annotated[QuizAi, Depends(get_quiz_ai)]
