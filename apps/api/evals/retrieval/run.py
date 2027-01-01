import argparse
import sys
from argparse import Namespace
from datetime import UTC, datetime
from pathlib import Path

from langfuse import Langfuse
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.chat.models import find_cheapest_image_model
from app.core.config import settings
from app.core.db import open_session
from app.core.storage import StorageError
from app.features.chat.ai import get_chat_ai
from app.features.chat.prompt import UNDERSTANDING_PROMPT_VERSION
from app.features.indexing.ai import IndexingAi
from app.features.indexing.descriptions import PROMPT_VERSION as FIGURE_PROMPT_VERSION
from evals.questions.cases import QUESTIONS_FILE, Question, read_questions
from evals.retrieval.chunks import list_unreadable
from evals.retrieval.memory import peak_memory_mb
from evals.retrieval.report import print_comparison, print_report, score_question
from evals.retrieval.results import SHIPPED_STRATEGY, RetrievalInfo, RetrievalRun, SearchedQuestion, read_retrieval_run
from evals.retrieval.searching import SearchModels, search_question
from evals.retrieval.tracing import describe_experiments
from evals.shared.asking import MAX_USD, ask_remaining, choose_question_ids
from evals.shared.errors import EvalError
from evals.shared.experiments import describe_question, open_dataset
from evals.shared.groups import is_answerable
from evals.shared.library import IndexedDocument, index_library, open_library
from evals.shared.limits import check_everything_is_local, check_tracing
from evals.shared.models import choose_chat_model
from evals.shared.parsers import PARSER_PAIRS, use_parser
from evals.shared.run_files import Run

RESULTS_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "results" / "retrieval"
STORAGE_ERROR = "Local file storage isn't running. Start it with `node infra/local/start.mjs`."


def main(arguments: list[str] | None = None) -> None:
    options = read_options(arguments)
    sys.stdout.reconfigure(encoding="utf-8")
    settings.personal_credits_enabled = False
    use_parser(options.parser)
    langfuse = tracing.start_tracing()
    try:
        check_everything_is_local()
        check_tracing(langfuse)
        questions = read_questions(QUESTIONS_FILE)
        previous = read_retrieval_run(options.compare) if options.compare else None
        models = choose_models(options.model)
        with open_session() as db:
            run = evaluate(db, langfuse, options, models, questions)
            unreadable = list_unreadable(db, run, questions)
    except EvalError as error:
        sys.exit(str(error))
    except StorageError:
        sys.exit(STORAGE_ERROR)
    finally:
        langfuse.flush()

    print_report(run, questions, unreadable)
    if previous is not None:
        print_comparison(previous, run, questions)
    print(f"\nSaved {run.path}")


def read_options(arguments: list[str] | None) -> Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m evals.retrieval",
        description="Index the test documents and score every search strategy on the questions about them. "
        "With a local model everything runs on free local models. With any other model this makes paid calls.",
    )
    parser.add_argument("model", help="chat model that rewrites the questions, such as gpt-6-luna or qwen3:4b")
    parser.add_argument("--parser", choices=PARSER_PAIRS, default="pdfium", help="what reads the files")
    parser.add_argument("--questions", nargs="+", metavar="ID", help="search only these questions")
    parser.add_argument("--reindex", action="store_true", help="index every document again, even if unchanged")
    parser.add_argument("--compare", type=Path, metavar="FILE", help="results file of an earlier run")
    parser.add_argument("--resume", type=Path, metavar="FILE", help="results file of a stopped run to finish")
    return parser.parse_args(arguments)


def choose_models(name: str) -> SearchModels:
    model = choose_chat_model(name, "VOYAGE_API_KEY")
    provider = "ollama" if model.is_local else "voyage"
    settings.embedding_provider = provider
    settings.rerank_provider = provider
    return SearchModels(chat_model=model, ai=get_chat_ai())


def evaluate(
    db: Session, langfuse: Langfuse, options: Namespace, models: SearchModels, questions: list[Question]
) -> RetrievalRun:
    resumed = read_retrieval_run(options.resume) if options.resume else None
    if resumed is not None:
        check_same_run(resumed, models, options.parser)
    question_ids = choose_question_ids(options.questions, questions)

    indexing = choose_indexing_ai(models)
    library = open_library(db, options.parser, indexing.embedder)
    documents = index_library(db, library, indexing, MAX_USD, options.reindex)
    run = resumed or start_run(options.parser, models, indexing, question_ids, documents)

    items = open_dataset(langfuse, QUESTIONS_FILE, [describe_question(question) for question in questions])
    experiments = describe_experiments(run)

    def ask(question: Question) -> SearchedQuestion:
        return search_question(db, library, models, experiments, items[question.id], question)

    def describe(question: Question, result: SearchedQuestion) -> str:
        if not is_answerable(question):
            return "searched"
        return "found" if score_question(run, question, SHIPPED_STRATEGY).hit else "not found"

    ask_remaining(db, run, questions, ask, describe, models.chat_model.is_local)
    return run


def choose_indexing_ai(models: SearchModels) -> IndexingAi:
    image_model = None if models.chat_model.is_local else find_cheapest_image_model()
    return IndexingAi(models.ai.retrieval.embedder, image_model, models.ai.provider_for)


def start_run(
    parser: str,
    models: SearchModels,
    indexing: IndexingAi,
    question_ids: list[str],
    documents: list[IndexedDocument],
) -> RetrievalRun:
    was_indexed = any(document.seconds is not None for document in documents)
    info = RetrievalInfo(
        run_at=datetime.now(UTC),
        questions_file=QUESTIONS_FILE.name,
        question_ids=question_ids,
        parser=parser,
        model=models.chat_model.id,
        embedding_model=models.ai.retrieval.embedder.model_name,
        reranker_model=models.ai.retrieval.reranker.model_name,
        understanding_prompt=UNDERSTANDING_PROMPT_VERSION,
        image_model=indexing.image_model.id if indexing.image_model else None,
        figure_prompt=FIGURE_PROMPT_VERSION if indexing.image_model else None,
        documents=documents,
        peak_memory_mb=peak_memory_mb() if was_indexed else None,
    )
    return Run.start(RESULTS_DIRECTORY, f"{parser}_{info.model}", info)


def check_same_run(run: RetrievalRun, models: SearchModels, parser: str) -> None:
    info = run.info
    if (info.model, info.parser, info.questions_file) != (models.chat_model.id, parser, QUESTIONS_FILE.name):
        raise EvalError(
            f"{run.path.name} is a run of {info.model} with the {info.parser} parser "
            f"on {info.questions_file}. Resume it with the same ones."
        )
