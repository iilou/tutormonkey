from collections.abc import Callable

from langfuse import Evaluation

from app.core.search.retrieval import Strategy
from evals.questions.cases import Question
from evals.retrieval.results import STRATEGIES, RetrievalRun, Search
from evals.retrieval.scores import score_search
from evals.shared.experiments import Experiment, Item, pass_or_fail, record
from evals.shared.groups import is_answerable


def describe_experiments(run: RetrievalRun) -> dict[Strategy, Experiment]:
    info = run.info
    metadata = {
        "parser": info.parser,
        "rewriting_model": info.model,
        "understanding_prompt": info.understanding_prompt,
        "embedding_model": info.embedding_model,
        "reranker_model": info.reranker_model,
    }
    return {
        strategy: Experiment("retrieval", f"{run.path.stem}_{strategy}", {**metadata, "strategy": strategy})
        for strategy in STRATEGIES
    }


def record_search(experiment: Experiment, item: Item, question: Question, search: Callable[[], Search]) -> Search:
    def score(found: Search) -> list[Evaluation]:
        if not is_answerable(question):
            return []
        scores = score_search(question, found.passages)
        return [
            pass_or_fail("hit@5", scores.hit),
            *(
                Evaluation(name=name, value=value, data_type="NUMERIC")
                for name, value in (("mrr", scores.mrr), ("ndcg@5", scores.ndcg), ("precision@5", scores.precision))
            ),
        ]

    return record(experiment, item, search, score)
