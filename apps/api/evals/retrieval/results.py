from decimal import Decimal
from pathlib import Path
from typing import get_args

from pydantic import BaseModel

from app.core.search.passages import LibraryPassage
from app.core.search.retrieval import Strategy
from evals.shared.library import IndexedDocument
from evals.shared.run_files import QuestionResult, Record, Run, RunInfo, read_run
from evals.shared.usage import Usage

STRATEGIES: tuple[Strategy, ...] = get_args(Strategy)
SHIPPED_STRATEGY: Strategy = "hybrid_rerank"


class RetrievalInfo(RunInfo):
    parser: str
    model: str
    embedding_model: str
    reranker_model: str
    understanding_prompt: str
    image_model: str | None
    figure_prompt: str | None
    documents: list[IndexedDocument]
    peak_memory_mb: float | None

    @property
    def setup_cost_usd(self) -> Decimal:
        return sum((document.cost_usd for document in self.documents), Decimal(0))


class Passage(BaseModel):
    document: str
    page: int
    text: str
    is_figure: bool


class FoundPassage(LibraryPassage, Passage):
    pass


class Search(Record):
    passages: list[FoundPassage] = []
    seconds: float | None = None
    usage: Usage = Usage()


class Rewrite(Record):
    problem: str | None = None
    search_query: str | None = None
    other_request: str | None = None
    usage: Usage = Usage()


class SearchedQuestion(QuestionResult):
    rewrite: Rewrite
    searches: dict[Strategy, Search]

    @property
    def cost_usd(self) -> Decimal:
        return self.rewrite.usage.cost_usd + sum(search.usage.cost_usd for search in self.searches.values())


RetrievalRun = Run[RetrievalInfo, SearchedQuestion]


def read_retrieval_run(path: Path) -> RetrievalRun:
    return read_run(path, RetrievalInfo, SearchedQuestion, "evals.retrieval")
