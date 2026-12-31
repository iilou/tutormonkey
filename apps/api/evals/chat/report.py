from evals.chat.results import IndexedDocument, Run
from evals.chat.scoring import (
    CATEGORY_GROUPS,
    DISTANCE_GROUPS,
    KIND_GROUPS,
    TOTAL_GROUPS,
    Score,
    count,
    is_answerable,
    score_question,
)
from evals.chat.tables import format_average, format_score, print_list, print_table
from evals.questions.cases import Category, Question

SEARCH_COLUMNS = ["Hit@5", "MRR", "Precision@5", "nDCG@5"]
FIGURE_NOTE = (
    "A run from before figures were indexed has no figure passages, "
    "so questions that need a figure are left out of the search scores.\n"
)
CHUNKS_CHANGED_NOTE = (
    "Unreadable evidence: not checked, because the documents were indexed again or removed since this run.\n"
)
CHECK_LABELS = {
    "faithfulness": "Faithful to the passages",
    "citation_correctness": "Citations support their sentences",
}


def print_report(run: Run, questions: list[Question], unreadable: list[str] | None) -> None:
    done = [question for question in questions if question.id in run.results]
    print(f"\n{describe_run(run)}\n")
    print_scores(run, done)
    print_figure_note(run)
    if not run.info.is_retrieval_only:
        print_checks(run, done)
    print_problems(run, done)
    print_unreadable(unreadable)
    print_indexing(run.info.documents, run.info.peak_memory_mb)
    print(f"Whole run: ${run.spent_usd:.4f}")


def describe_run(run: Run) -> str:
    info = run.info
    figures = f"figures described by {info.image_model}" if info.image_model else "no figure descriptions"
    judging = "search only" if info.is_retrieval_only else f"judged by {info.judge_model}"
    return (
        f"{info.parser} parser, {figures}, {info.model}, {info.embedding_model}, {info.reranker_model}, "
        f"{judging}: {len(run.results)} of {len(info.question_ids)} questions"
    )


def print_scores(run: Run, questions: list[Question]) -> None:
    answerable = [question for question in questions if is_answerable(question)]
    has_answers = not run.info.is_retrieval_only
    rows = []
    for group in (*TOTAL_GROUPS, *KIND_GROUPS, *CATEGORY_GROUPS, *DISTANCE_GROUPS):
        chosen = [question for question in answerable if group.holds(question)]
        if chosen:
            answers = [format_score(correct(run, chosen))] if has_answers else []
            rows.append([group.label, *format_search(run, chosen), *answers])
    refusals = [question for question in questions if question.category == Category.NO_ANSWER]
    if refusals and has_answers:
        rows.append(["No answer: said so", *("" for _ in SEARCH_COLUMNS), format_score(correct(run, refusals))])
    print_table(["Questions", *SEARCH_COLUMNS, *(["Answer correct"] if has_answers else [])], rows)


def format_search(run: Run, questions: list[Question]) -> list[str]:
    scores = [scores for question in questions if (scores := score_question(run, question)) is not None]
    return [
        format_score(count([score.hit for score in scores])),
        format_average([score.mrr for score in scores]),
        format_average([score.precision for score in scores]),
        format_average([score.ndcg for score in scores]),
    ]


def print_figure_note(*runs: Run) -> None:
    if any(run.info.is_from_before_figures for run in runs):
        print(FIGURE_NOTE)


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


def print_unreadable(unreadable: list[str] | None) -> None:
    if unreadable is None:
        print(CHUNKS_CHANGED_NOTE)
        return
    print_list("Unreadable: no passage in the library holds it, so search couldn't find it", unreadable)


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


def read_answers(run: Run, questions: list[Question]) -> list[bool | None]:
    return [run.results[question.id].is_correct for question in questions]


def correct(run: Run, questions: list[Question]) -> Score:
    return count(read_answers(run, questions))
