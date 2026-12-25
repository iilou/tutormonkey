from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends

from app.core.ai.chat.base import ChatProvider, get_chat_provider
from app.core.ai.chat.models import ChatModel


@dataclass(frozen=True)
class AnnotationAi:
    provider_for: Callable[[ChatModel], ChatProvider]


def get_annotation_ai() -> AnnotationAi:
    return AnnotationAi(provider_for=get_chat_provider)


AnnotationAiDependency = Annotated[AnnotationAi, Depends(get_annotation_ai)]
