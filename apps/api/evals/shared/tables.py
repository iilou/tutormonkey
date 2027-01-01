import math
from decimal import Decimal

from evals.questions.cases import Question
from evals.shared.groups import Score


def format_score(score: Score) -> str:
    if score.total == 0:
        return "–"
    return f"{score.passed}/{score.total} ({score.passed / score.total:.0%})"


def format_average(values: list[float], decimals: int = 2) -> str:
    if not values:
        return "–"
    return f"{sum(values) / len(values):,.{decimals}f}"


def print_table(header: list[str], rows: list[list[str]]) -> None:
    for cells in (header, [":---"] * len(header), *rows):
        print(f"| {' | '.join(cells)} |")
    print()


def print_list(title: str, lines: list[str]) -> None:
    if not lines:
        return
    print(f"{title}:")
    for line in lines:
        print(f"- {line}")
    print()


def print_changes(label: str, changes: list[tuple[Question, bool | None, bool | None]]) -> None:
    broken = [f"{question.id}: {question.question}" for question, old, new in changes if old and new is False]
    fixed = [f"{question.id}: {question.question}" for question, old, new in changes if new and old is False]
    print_list(f"{label}, right to wrong ({len(broken)})", broken)
    print_list(f"{label}, wrong to right ({len(fixed)})", fixed)


def format_seconds(values: list[float]) -> str:
    if not values:
        return "–"
    ordered = sorted(values)
    middle, slow = (ordered[math.ceil(share * len(ordered)) - 1] for share in (0.5, 0.95))
    return f"{middle:.2f} s / {slow:.2f} s"


def format_cost_per_thousand(costs: list[Decimal]) -> str:
    if not costs:
        return "–"
    return f"${sum(costs) / len(costs) * 1000:.2f}"
