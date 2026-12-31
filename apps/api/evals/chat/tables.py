from evals.chat.scoring import Score


def format_score(score: Score) -> str:
    if score.total == 0:
        return "–"
    return f"{score.passed}/{score.total} ({score.passed / score.total:.0%})"


def format_average(values: list[float]) -> str:
    if not values:
        return "–"
    return f"{sum(values) / len(values):.2f}"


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
