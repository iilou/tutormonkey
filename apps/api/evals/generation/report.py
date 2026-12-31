from collections.abc import Callable
from dataclasses import dataclass

from app.core.ai.judges.base import Criterion
from evals.generation.results import GenerationRun
from evals.questions.cases import Category, Question
from evals.shared.groups import ALL_GROUPS, count, is_answerable
from evals.shared.tables import (
    format_average,
    format_cost_per_thousand,
    format_score,
    format_seconds,
    print_changes,
    print_list,
    print_table,
)

CRITERIA: dict[Criterion, str] = {
    "gap_disclosure": "Gap disclosure",
    "faithfulness": "Faithfulness",
    "citation_correctness": "Citation correctness",
    "answer_correctness": "Answer correctness",
}
GROUP_CRITERIA: list[Criterion] = ["answer_correctness", "faithfulness", "citation_correctness"]


@dataclass(frozen=True)
class Metric:
    label: str
    criterion: Criterion
    holds: Callable[[Question], bool] = lambda question: True


METRICS = [
    Metric("Answer correctness", "answer_correctness"),
    Metric("Gap disclosure, not covered", "gap_disclosure", lambda q: q.category == Category.NO_ANSWER),
    Metric("Gap disclosure, partly covered", "gap_disclosure", lambda q: q.category == Category.PARTLY_COVERED),
    Metric("Faithfulness", "faithfulness"),
    Metric("Citation correctness", "citation_correctness"),
]


def print_report(run: GenerationRun, questions: list[Question]) -> None:
    done = [question for question in questions if question.id in run.results]
    print(f"\n{describe_run(run)}\n")
    print_table(["Metric", "Passed"], [[metric.label, measure(run, done, metric)] for metric in METRICS])

    answerable = [question for question in done if is_answerable(question)]
    groups = [(group.label, [question for question in answerable if group.holds(question)]) for group in ALL_GROUPS]
    rows = [
        [label, *(score(run, members, criterion) for criterion in GROUP_CRITERIA)]
        for label, members in groups
        if members
    ]
    print_table(["Questions", *(CRITERIA[criterion] for criterion in GROUP_CRITERIA)], rows)

    print_performance(run)
    print_problems(run)
    print(f"Whole run: ${run.spent_usd:.4f}")


def describe_run(run: GenerationRun) -> str:
    info = run.info
    return (
        f"{info.model} with {info.chat_prompt} on the passages of {info.retrieval_file}, "
        f"judged by {info.judge_model}: {len(run.results)} of {len(info.question_ids)} questions"
    )


def measure(run: GenerationRun, questions: list[Question], metric: Metric) -> str:
    return score(run, [question for question in questions if metric.holds(question)], metric.criterion)


def score(run: GenerationRun, questions: list[Question], criterion: Criterion) -> str:
    return format_score(count([run.results[question.id].passed(criterion) for question in questions]))


def print_performance(run: GenerationRun) -> None:
    answers = [answer for answer in run.results.values() if answer.problem is None]
    first_tokens = [answer.first_token_seconds for answer in answers if answer.first_token_seconds is not None]
    tokens_in = format_average([answer.usage.input_tokens for answer in answers], 0)
    tokens_out = format_average([answer.usage.output_tokens for answer in answers], 0)
    rows = [
        ["Time to first token, p50 / p95", format_seconds(first_tokens)],
        ["Full answer, p50 / p95", format_seconds([answer.seconds for answer in answers])],
        ["Cost per 1,000 answers", format_cost_per_thousand([answer.usage.cost_usd for answer in answers])],
        ["Tokens in / out, mean", f"{tokens_in} / {tokens_out}"],
    ]
    print_table(["Performance, without search and judge", run.info.model], rows)


def print_problems(run: GenerationRun) -> None:
    answers = run.results.values()
    print_list("Counted as wrong without an answer", [f"{a.id}: {a.problem}" for a in answers if a.problem])
    print_list("Cut off at the length limit", [answer.id for answer in answers if answer.was_cut_off])
    unjudged = [
        f"{answer.id}, {criterion}: {verdict.justification}"
        for answer in answers
        for criterion, verdict in answer.verdicts.items()
        if verdict.passed is None
    ]
    print_list("Not judged, so left out of the scores", unjudged)


def print_comparison(before: GenerationRun, after: GenerationRun, questions: list[Question]) -> None:
    runs = (before, after)
    shared = [question for question in questions if all(question.id in run.results for run in runs)]
    print(f"\nCompared with {before.path.name} on {len(shared)} shared questions")
    print(f"Before: {describe_run(before)}\n")
    rows = [[metric.label, " → ".join(measure(run, shared, metric) for run in runs)] for metric in METRICS]
    print_table(["Metric", "Passed"], rows)
    print_list("Not comparable, because the judge's rules changed", changed_rules(before, after))
    for criterion, label in CRITERIA.items():
        changes = [(question, *(run.results[question.id].passed(criterion) for run in runs)) for question in shared]
        print_changes(label, changes)


def changed_rules(before: GenerationRun, after: GenerationRun) -> list[str]:
    old, new = before.info.judge_prompts, after.info.judge_prompts
    return [label for criterion, label in CRITERIA.items() if old.get(criterion) != new.get(criterion)]
