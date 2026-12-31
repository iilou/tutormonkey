from collections.abc import Callable
from dataclasses import dataclass

from evals.chat.results import Run
from evals.chat.search_scores import SearchScores, score_search
from evals.documents.plan import CHAPTERS, DECKS, Kind
from evals.questions.cases import Category, Figure, Question

SLIDES = "Slides"
KIND_LABELS = {
    Kind.CLEAN: "Clean PDF",
    Kind.SCANNED: "Scanned",
    Kind.DISTORTED: "Scanned and distorted",
    Kind.COLUMNS: "Three columns",
}
KINDS = {chapter.file_name: KIND_LABELS[chapter.kind] for chapter in CHAPTERS} | {
    deck.file_name: SLIDES for deck in DECKS
}
CLEAN_KINDS = {KIND_LABELS[Kind.CLEAN], SLIDES}
CATEGORY_LABELS = {
    Category.SIMPLE: "Simple",
    Category.MEMORY: "Memory",
    Category.DIAGRAM: "Diagram",
    Category.MULTI_HOP: "Multi-hop",
}
MEMORY_DISTANCES = (1, 3, 5, 10)


@dataclass(frozen=True)
class Group:
    label: str
    holds: Callable[[Question], bool]


@dataclass(frozen=True)
class Score:
    passed: int
    total: int


def is_answerable(question: Question) -> bool:
    return question.category != Category.NO_ANSWER


def kind_of(question: Question) -> str:
    return KINDS[question.opened.document]


def is_clean(question: Question) -> bool:
    return kind_of(question) in CLEAN_KINDS


TOTAL_GROUPS = [
    Group("All", lambda question: True),
    Group("Clean documents", is_clean),
    Group("Messy documents", lambda question: not is_clean(question)),
]
KIND_GROUPS = [
    Group(label, lambda question, label=label: kind_of(question) == label)
    for label in (KIND_LABELS[Kind.CLEAN], SLIDES, *(KIND_LABELS[kind] for kind in Kind if kind != Kind.CLEAN))
]
CATEGORY_GROUPS = [
    Group(label, lambda question, category=category: question.category == category)
    for category, label in CATEGORY_LABELS.items()
]
DISTANCE_GROUPS = [
    Group(
        f"Memory, {distance} turn{'s' if distance > 1 else ''} ago",
        lambda question, distance=distance: question.turns_back == distance,
    )
    for distance in MEMORY_DISTANCES
]


def needs_figure(question: Question) -> bool:
    return any(all(isinstance(evidence, Figure) for evidence in fact) for fact in question.facts)


def can_score_search(run: Run, question: Question) -> bool:
    return is_answerable(question) and not (run.info.is_from_before_figures and needs_figure(question))


def score_question(run: Run, question: Question) -> SearchScores | None:
    if not can_score_search(run, question):
        return None
    return score_search(question, run.results[question.id].passages)


def count(values: list[bool | None]) -> Score:
    known = [value for value in values if value is not None]
    return Score(passed=sum(known), total=len(known))
