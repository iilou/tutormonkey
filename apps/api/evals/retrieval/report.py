from collections.abc import Callable

from app.core.search.retrieval import Strategy
from evals.questions.cases import Question
from evals.retrieval.results import SHIPPED_STRATEGY, STRATEGIES, RetrievalInfo, RetrievalRun, Search
from evals.retrieval.scores import SearchScores, score_search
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

SCORE_COLUMNS = ["Hit@5", "MRR", "nDCG@5", "Precision@5"]
STRATEGY_LABELS: dict[Strategy, str] = {
    "bm25": "Keyword (BM25)",
    "dense": "Dense",
    "hybrid": "Hybrid (BM25 + dense)",
    "dense_rerank": "Dense + rerank",
    "hybrid_rerank": "Hybrid + rerank (shipped)",
}
CHUNKS_CHANGED_NOTE = (
    "Unreadable evidence: not checked, because the documents were indexed again or removed since this run.\n"
)


def print_report(run: RetrievalRun, questions: list[Question], unreadable: list[str] | None) -> None:
    done = [question for question in questions if question.id in run.results]
    answerable = [question for question in done if is_answerable(question)]
    print(f"\n{describe_run(run)}\n")
    rows = [[STRATEGY_LABELS[strategy], *format_scores(run, answerable, strategy)] for strategy in STRATEGIES]
    print_table(["Strategy", *SCORE_COLUMNS], rows)

    print(f"{STRATEGY_LABELS[SHIPPED_STRATEGY]} by kind of question:\n")
    groups = [(group.label, [question for question in answerable if group.holds(question)]) for group in ALL_GROUPS]
    rows = [[label, *format_scores(run, members, SHIPPED_STRATEGY)] for label, members in groups if members]
    print_table(["Questions", *SCORE_COLUMNS], rows)

    print_performance(run)
    results = [run.results[question.id] for question in done]
    print_list("Not searched, so counted as misses", [f"{r.id}: {r.problem}" for r in results if r.problem])
    if unreadable is None:
        print(CHUNKS_CHANGED_NOTE)
    else:
        print_list("Unreadable: no passage in the library holds it, so search couldn't find it", unreadable)
    print_indexing(run.info)
    print(f"Whole run: ${run.spent_usd:.4f}")


def describe_run(run: RetrievalRun) -> str:
    info = run.info
    figures = f"figures described by {info.image_model}" if info.image_model else "no figure descriptions"
    return (
        f"{info.parser} parser, {figures}, questions rewritten by {info.model}, {info.embedding_model}, "
        f"{info.reranker_model}: {len(run.results)} of {len(info.question_ids)} questions"
    )


def format_scores(run: RetrievalRun, questions: list[Question], strategy: Strategy) -> list[str]:
    scores = [score_question(run, question, strategy) for question in questions]
    return [
        format_score(count([score.hit for score in scores])),
        format_average([score.mrr for score in scores]),
        format_average([score.ndcg for score in scores]),
        format_average([score.precision for score in scores]),
    ]


def score_question(run: RetrievalRun, question: Question, strategy: Strategy) -> SearchScores:
    return score_search(question, run.results[question.id].searches[strategy].passages)


def print_performance(run: RetrievalRun) -> None:
    searched = [result for result in run.results.values() if result.problem is None]

    def measure(strategy: Strategy, read: Callable[[Search], object]) -> list:
        return [read(result.searches[strategy]) for result in searched]

    rows = [
        [
            STRATEGY_LABELS[strategy],
            format_seconds(measure(strategy, lambda search: search.seconds)),
            format_cost_per_thousand(measure(strategy, lambda search: search.usage.cost_usd)),
            format_average(measure(strategy, lambda search: search.usage.input_tokens), 0),
        ]
        for strategy in STRATEGIES
    ]
    print_table(["Strategy", "Search time, p50 / p95", "Per 1,000 searches", "Tokens, mean"], rows)
    rewrites = [result.rewrite.usage for result in searched]
    print(
        f"Rewriting: {format_cost_per_thousand([usage.cost_usd for usage in rewrites])} per 1,000 questions, "
        f"{format_average([usage.input_tokens for usage in rewrites], 0)} tokens in and "
        f"{format_average([usage.output_tokens for usage in rewrites], 0)} out on average.\n"
    )


def print_indexing(info: RetrievalInfo) -> None:
    timed = [document for document in info.documents if document.seconds is not None and document.error is None]
    if not timed:
        print("Indexing: not measured, because no document was indexed in this run. Pass --reindex to measure it.")
        return
    pages = sum(document.pages for document in timed)
    seconds = sum(document.seconds for document in timed)
    cost = sum(document.cost_usd for document in timed)
    print(
        f"Indexing: {seconds / pages:.2f} s per page over {pages} pages, "
        f"{info.peak_memory_mb:.0f} MB peak memory, ${cost:.4f}"
    )


def print_comparison(before: RetrievalRun, after: RetrievalRun, questions: list[Question]) -> None:
    runs = (before, after)
    shared = [q for q in questions if is_answerable(q) and all(q.id in run.results for run in runs)]
    print(f"\nCompared with {before.path.name} on {len(shared)} shared questions")
    print(f"Before: {describe_run(before)}\n")
    rows = []
    for strategy in STRATEGIES:
        pairs = zip(*(format_scores(run, shared, strategy) for run in runs), strict=True)
        rows.append([STRATEGY_LABELS[strategy], *(f"{old} → {new}" for old, new in pairs)])
    print_table(["Strategy", *SCORE_COLUMNS], rows)
    changes = [(q, *(score_question(run, q, SHIPPED_STRATEGY).hit for run in runs)) for q in shared]
    print_changes("Hit@5 with the shipped strategy", changes)
