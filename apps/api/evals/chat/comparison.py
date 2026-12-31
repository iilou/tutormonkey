from evals.chat.report import (
    SEARCH_COLUMNS,
    correct,
    describe_run,
    format_search,
    print_figure_note,
    read_answers,
)
from evals.chat.results import Run
from evals.chat.scoring import TOTAL_GROUPS, Group, can_score_search, is_answerable, score_question
from evals.chat.tables import format_score, print_list, print_table
from evals.questions.cases import Question


def print_comparison(before: Run, after: Run, questions: list[Question]) -> None:
    runs = (before, after)
    shared = [question for question in questions if all(question.id in run.results for run in runs)]
    searched = [question for question in shared if all(can_score_search(run, question) for run in runs)]
    has_answers = not any(run.info.is_retrieval_only for run in runs)
    print(f"\nCompared with {before.path.name} on {len(shared)} shared questions")
    print(f"Before: {describe_run(before)}\n")

    header = ["Questions", *SEARCH_COLUMNS, *(["Answer correct"] if has_answers else [])]
    rows = [compare_group(before, after, group, shared, searched, has_answers) for group in TOTAL_GROUPS]
    print_table(header, rows)
    print_figure_note(*runs)
    print_changes("Hit@5", searched, *(read_hits(run, searched) for run in runs))
    if has_answers:
        print_changes("Answer correct", shared, *(read_answers(run, shared) for run in runs))


def compare_group(
    before: Run, after: Run, group: Group, shared: list[Question], searched: list[Question], has_answers: bool
) -> list[str]:
    in_group = [question for question in searched if group.holds(question)]
    pairs = list(zip(format_search(before, in_group), format_search(after, in_group), strict=True))
    if has_answers:
        answered = [question for question in shared if is_answerable(question) and group.holds(question)]
        pairs.append((format_score(correct(before, answered)), format_score(correct(after, answered))))
    return [group.label, *(f"{old} → {new}" for old, new in pairs)]


def read_hits(run: Run, questions: list[Question]) -> list[bool | None]:
    return [score_question(run, question).hit for question in questions]


def print_changes(label: str, questions: list[Question], before: list[bool | None], after: list[bool | None]) -> None:
    changes = list(zip(questions, before, after, strict=True))
    broken = [f"{question.id}: {question.question}" for question, old, new in changes if old and new is False]
    fixed = [f"{question.id}: {question.question}" for question, old, new in changes if new and old is False]
    print_list(f"{label}, right to wrong ({len(broken)})", broken)
    print_list(f"{label}, wrong to right ({len(fixed)})", fixed)
