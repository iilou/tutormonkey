from collections.abc import Callable
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends

from app.core.ai.chat.base import ChatProvider, get_chat_provider
from app.core.ai.chat.models import ChatModel


@dataclass(frozen=True)
class NoteAi:
    provider_for: Callable[[ChatModel], ChatProvider]


def get_note_ai() -> NoteAi:
    return NoteAi(provider_for=get_chat_provider)


NoteAiDependency = Annotated[NoteAi, Depends(get_note_ai)]
