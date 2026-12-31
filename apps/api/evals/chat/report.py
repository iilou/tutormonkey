from evals.chat.results import IndexedDocument, Run
from evals.chat.scoring import (
    CATEGORY_GROUPS,
    DISTANCE_GROUPS,
    KIND_GROUPS,
    TOTAL_GROUPS,
    Group,
    Score,
    count,
    is_answerable,
)
from evals.questions.cases import Category, Question

CHECK_LABELS = {
    "faithfulness": "Faithful to the passages",
    "citation_correctness": "Citations support their sentences",
}


def print_report(run: Run, questions: list[Question]) -> None:
    done = [question for question in questions if question.id in run.results]
    print(f"\n{describe_run(run)}\n")
    print_scores(run, done)
    print_checks(run, done)
    print_problems(run, done)
    print_indexing(run.info.documents, run.info.peak_memory_mb)
    print(f"Whole run: ${run.spent_usd:.4f}")


def describe_run(run: Run) -> str:
    info = run.info
    figures = f"figures described by {info.image_model}" if info.image_model else "no figure descriptions"
    return (
        f"{info.parser} parser, {figures}, {info.model}, {info.embedding_model}, {info.reranker_model}, "
        f"judged by {info.judge_model}: {len(run.results)} of {len(info.question_ids)} questions"
    )


def print_scores(run: Run, questions: list[Question]) -> None:
    answerable = [question for question in questions if is_answerable(question)]
    rows = []
    for group in (*TOTAL_GROUPS, *KIND_GROUPS, *CATEGORY_GROUPS, *DISTANCE_GROUPS):
        chosen = [question for question in answerable if group.holds(question)]
        if chosen:
            rows.append([group.label, format_score(pages_found(run, chosen)), format_score(correct(run, chosen))])
    refusals = [question for question in questions if question.category == Category.NO_ANSWER]
    if refusals:
        rows.append(["No answer: said so", "", format_score(correct(run, refusals))])
    print_table(["Questions", "Page found", "Answer correct"], rows)


def print_checks(run: Run, questions: list[Question]) -> None:
    rows = []
    for criterion, label in CHECK_LABELS.items():
        verdicts = [run.results[question.id].verdicts.get(criterion) for question in questions]
        rows.append([label, format_score(count([verdict.passed for verdict in verdicts if verdict is not None]))])
    answered = [run.results[question.id] for question in questions if is_answerable(question)]
    rows.append(["Cites a source", format_score(count([bool(result.cited) for result in answered if result.answer]))])
    print_table(["Check", "Passed"], rows)


def print_problems(run: Run, questions: list[Question]) -> None:
    results = [run.results[question.id] for question in questions]
    print_list("Counted as wrong without an answer", [f"{r.id}: {r.problem}" for r in results if r.problem])
    print_list("Cut off at the length limit", [result.id for result in results if result.was_cut_off])
    unjudged = [
        f"{result.id}, {criterion}: {verdict.justification}"
        for result in results
        for criterion, verdict in result.verdicts.items()
        if verdict.passed is None
    ]
    print_list("Not judged, so left out of the scores", unjudged)


def print_indexing(documents: list[IndexedDocument], peak_memory_mb: float | None) -> None:
    timed = [document for document in documents if document.seconds is not None and document.error is None]
    if not timed:
        print("Indexing: not measured, because no document was indexed in this run. Pass --reindex to measure it.")
        return
    pages = sum(document.pages for document in timed)
    seconds = sum(document.seconds for document in timed)
    cost = sum(document.cost_usd for document in timed)
    print(
        f"Indexing: {seconds / pages:.2f} s per page over {pages} pages, "
        f"{peak_memory_mb:.0f} MB peak memory, ${cost:.4f}"
    )


def print_comparison(before: Run, after: Run, questions: list[Question]) -> None:
    shared = [question for question in questions if question.id in before.results and question.id in after.results]
    print(f"\nCompared with {before.path.name} on {len(shared)} shared questions")
    print(f"Before: {describe_run(before)}\n")

    answerable = [question for question in shared if is_answerable(question)]
    rows = [compare_group(before, after, group, answerable) for group in TOTAL_GROUPS]
    print_table(["Questions", "Page found", "Answer correct"], rows)
    print_changes("Page found", shared, *(read_pages(run, shared) for run in (before, after)))
    print_changes("Answer correct", shared, *(read_answers(run, shared) for run in (before, after)))


def compare_group(before: Run, after: Run, group: Group, questions: list[Question]) -> list[str]:
    chosen = [question for question in questions if group.holds(question)]
    cells = [group.label]
    for measure in (pages_found, correct):
        cells.append(f"{format_score(measure(before, chosen))} → {format_score(measure(after, chosen))}")
    return cells


def print_changes(label: str, questions: list[Question], before: list[bool | None], after: list[bool | None]) -> None:
    changes = list(zip(questions, before, after, strict=True))
    broken = [f"{question.id}: {question.question}" for question, old, new in changes if old and new is False]
    fixed = [f"{question.id}: {question.question}" for question, old, new in changes if new and old is False]
    print_list(f"{label}, right to wrong ({len(broken)})", broken)
    print_list(f"{label}, wrong to right ({len(fixed)})", fixed)


def read_pages(run: Run, questions: list[Question]) -> list[bool | None]:
    return [run.results[question.id].page_found for question in questions]


def read_answers(run: Run, questions: list[Question]) -> list[bool | None]:
    return [run.results[question.id].is_correct for question in questions]


def pages_found(run: Run, questions: list[Question]) -> Score:
    return count(read_pages(run, questions))


def correct(run: Run, questions: list[Question]) -> Score:
    return count(read_answers(run, questions))


def format_score(score: Score) -> str:
    if score.total == 0:
        return "–"
    return f"{score.passed}/{score.total} ({score.passed / score.total:.0%})"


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
