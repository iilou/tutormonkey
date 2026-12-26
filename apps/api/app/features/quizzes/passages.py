from dataclasses import dataclass
from random import Random
from typing import Literal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.ai.budget import MAX_EVIDENCE_CHARACTERS
from app.core.models import Chunk

RUN_LENGTHS = [3, 2, 1]
LOOK_CHARACTERS = 1_200

Direction = Literal["look_back", "look_ahead"]


@dataclass(frozen=True)
class PageRange:
    start: int
    end: int


@dataclass(frozen=True)
class ChunkSpot:
    chunk_index: int
    length: int


@dataclass(frozen=True)
class Passage:
    source_id: str
    chunk_id: str
    chunk_index: int
    location: dict
    text: str


PAGE_NUMBER = func.coalesce(Chunk.location["page"].as_integer(), Chunk.location["slide"].as_integer())


def list_spots(db: Session, document_id: UUID, pages: PageRange | None) -> list[ChunkSpot]:
    query = (
        select(Chunk.chunk_index, func.length(Chunk.text))
        .where(Chunk.document_id == document_id)
        .order_by(Chunk.chunk_index)
    )
    if pages is not None:
        query = query.where(PAGE_NUMBER.between(pages.start, pages.end))
    return [ChunkSpot(chunk_index=index, length=length) for index, length in db.execute(query)]


def pick_chunks(spots: list[ChunkSpot], used: set[int], random: Random) -> list[int]:
    free = {spot.chunk_index for spot in spots} - used
    for run_length in RUN_LENGTHS:
        runs = []
        for start in sorted(free):
            run = list(range(start, start + run_length))
            if free.issuperset(run):
                runs.append(run)
        if runs:
            return random.choice(runs)
    return []


def pick_best_match(spots: list[ChunkSpot], used: set[int], matches: list[int]) -> list[int]:
    free = {spot.chunk_index for spot in spots} - used
    for index in matches:
        if index in free:
            return [index]
    return []


def add_chunks(
    spots: list[ChunkSpot],
    used: set[int],
    chosen: list[int],
    direction: Direction,
) -> list[int]:
    lengths = {spot.chunk_index: spot.length for spot in spots}
    total = sum(lengths[index] for index in chosen)
    added = 0
    result = sorted(chosen)
    while added < LOOK_CHARACTERS:
        neighbour = result[-1] + 1
        if direction == "look_back":
            neighbour = result[0] - 1
        is_free = neighbour in lengths and neighbour not in used
        if not is_free or total + lengths[neighbour] > MAX_EVIDENCE_CHARACTERS:
            break
        total += lengths[neighbour]
        added += lengths[neighbour]
        result = sorted([*result, neighbour])
    return result


def load_passages(db: Session, document_id: UUID, chunk_indexes: list[int]) -> list[Passage]:
    query = (
        select(Chunk.id, Chunk.chunk_index, Chunk.location, Chunk.text)
        .where(Chunk.document_id == document_id, Chunk.chunk_index.in_(chunk_indexes))
        .order_by(Chunk.chunk_index)
    )
    passages = []
    for number, (chunk_id, chunk_index, location, text) in enumerate(db.execute(query), start=1):
        passages.append(
            Passage(
                source_id=f"S{number}",
                chunk_id=str(chunk_id),
                chunk_index=chunk_index,
                location=location,
                text=text,
            )
        )
    return passages
