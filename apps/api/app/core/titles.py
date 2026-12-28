from collections.abc import Callable
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.small_model import SmallModelAi, SmallPrompt, UnusableReply, ask_small_model

TITLE_OUTPUT_TOKENS = 40


@dataclass(frozen=True)
class TitlePrompt:
    name: str
    version: str
    instructions: str
    data: dict
    max_characters: int
    clean: Callable[[str], str]


def ask_for_title(db: Session, user_id: UUID, ai: SmallModelAi, prompt: TitlePrompt) -> str | None:
    def read_title(reply: str) -> str:
        return check_title(prompt.clean(reply), prompt.max_characters)

    small_prompt = SmallPrompt(
        name=prompt.name,
        version=prompt.version,
        instructions=prompt.instructions,
        data=prompt.data,
        max_output_tokens=TITLE_OUTPUT_TOKENS,
        read=read_title,
    )
    return ask_small_model(db, user_id, ai, small_prompt)


def check_title(title: str, max_characters: int) -> str:
    if not 0 < len(title) <= max_characters:
        raise UnusableReply("The title was empty or too long.")
    return title
