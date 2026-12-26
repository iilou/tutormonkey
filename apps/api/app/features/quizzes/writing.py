from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.ai.chat.models import ChatModel
from app.core.tracing import record_fallback
from app.features.quizzes.ai import QuizAi
from app.features.quizzes.model_calls import ask_model
from app.features.quizzes.passages import (
    ChunkSpot,
    Direction,
    PageRange,
    Passage,
    add_chunks,
    list_spots,
    load_passages,
    pick_best_match,
    pick_chunks,
)
from app.features.quizzes.prompt import WRITER_PROMPT_VERSION, EarlierQuestion, build_writer_request
from app.features.quizzes.questions import InvalidReply, QuestionDraft, build_question
from app.features.quizzes.replies import WriterReply

MAX_CALLS = 6
MAX_LOOKS = 2
MAX_INVALID_IN_A_ROW = 2


@dataclass(frozen=True)
class WritingTask:
    document_id: UUID
    pages: PageRange | None
    topic: str | None
    matches: list[int] | None
    prompt: str | None
    used: frozenset[int]
    earlier: list[EarlierQuestion]


@dataclass(frozen=True)
class WritingResult:
    draft: QuestionDraft | None
    passages: list[Passage]
    used: set[int]
    decisions: list[str]
    prompt_version: str = WRITER_PROMPT_VERSION


def write_question(
    db: Session,
    ai: QuizAi,
    user_id: UUID,
    model: ChatModel,
    task: WritingTask,
) -> WritingResult:
    spots = list_spots(db, task.document_id, task.pages)
    used = set(task.used)
    chosen = pick_place(ai, task, spots, used)
    looks = 0
    invalid_in_a_row = 0
    decisions: list[str] = []

    while len(decisions) < MAX_CALLS:
        passages = load_passages(db, task.document_id, chosen)
        if not passages:
            break
        directions = find_directions(spots, used, chosen, looks)
        request = build_writer_request(model, task.prompt, task.topic, passages, directions, task.earlier)
        reply = ask_model(db, ai, user_id, request, WriterReply)

        draft = None
        is_usable = reply is not None
        if reply is not None and reply.decision == "ask":
            draft = try_question(ai, reply, passages)
            is_usable = draft is not None
        if not is_usable:
            decisions.append("invalid")
            invalid_in_a_row += 1
            elsewhere = pick_place(ai, task, spots, used | set(chosen))
            if invalid_in_a_row == MAX_INVALID_IN_A_ROW and elsewhere:
                used |= set(chosen)
                chosen = elsewhere
                looks = 0
                invalid_in_a_row = 0
            continue

        invalid_in_a_row = 0
        decisions.append(reply.decision)
        if draft is not None:
            return WritingResult(draft, passages, used | set(chosen), decisions)
        if reply.decision in directions:
            chosen = add_chunks(spots, used, chosen, reply.decision)
            looks += 1
        else:
            used |= set(chosen)
            chosen = pick_place(ai, task, spots, used)
            looks = 0

    return WritingResult(None, [], used, decisions)


def pick_place(ai: QuizAi, task: WritingTask, spots: list[ChunkSpot], used: set[int]) -> list[int]:
    if task.matches is None:
        return pick_chunks(spots, used, ai.random)
    return pick_best_match(spots, used, task.matches)


def find_directions(
    spots: list[ChunkSpot],
    used: set[int],
    chosen: list[int],
    looks: int,
) -> list[Direction]:
    if looks >= MAX_LOOKS:
        return []
    directions: list[Direction] = []
    for direction in ("look_back", "look_ahead"):
        if len(add_chunks(spots, used, chosen, direction)) > len(chosen):
            directions.append(direction)
    return directions


def try_question(ai: QuizAi, reply: WriterReply, passages: list[Passage]) -> QuestionDraft | None:
    source_ids = {passage.source_id for passage in passages}
    try:
        return build_question(reply, source_ids, ai.random)
    except InvalidReply as error:
        record_fallback("quiz-write", str(error))
        return None
