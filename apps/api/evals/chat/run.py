import argparse
import sys
from argparse import Namespace
from datetime import UTC, datetime
from decimal import Decimal
from functools import partial
from pathlib import Path

from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.chat.models import find_available_chat_model, find_cheapest_image_model
from app.core.ai.judges.base import get_judge
from app.core.config import settings
from app.core.db import open_session
from app.core.storage import StorageError
from app.features.chat.ai import get_chat_ai
from app.features.chat.prompt import CHAT_PROMPT_VERSION, UNDERSTANDING_PROMPT_VERSION
from app.features.indexing.ai import IndexingAi
from app.features.indexing.descriptions import PROMPT_VERSION as FIGURE_PROMPT_VERSION
from evals.chat.answering import EvalModels, ask
from evals.chat.chunks import list_unreadable
from evals.chat.comparison import print_comparison
from evals.chat.errors import EvalError
from evals.chat.library import Library, index_library, open_library
from evals.chat.limits import check_everything_is_local, check_global_limit, check_tracing
from evals.chat.memory import peak_memory_mb
from evals.chat.parsers import PARSER_PAIRS, use_parser
from evals.chat.report import print_report
from evals.chat.results import IndexedDocument, Result, Run, RunInfo, read_run, start_run
from evals.chat.scoring import score_question
from evals.chat.tracing import trace_question
from evals.questions.cases import QUESTIONS_FILE, Question, read_questions

RESULTS_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "results" / "chat"
MAX_USD = Decimal("2.00")
UNAVAILABLE_ERROR = "{model} isn't available. Set its API key and GLOBAL_DAILY_LIMIT_USD, or choose another model."
MISSING_KEY_ERROR = "A paid run also needs {names}."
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
        previous = read_run(options.compare) if options.compare else None
        models = choose_models(options.model, options.retrieval_only)
        with open_session() as db:
            run = evaluate(db, options, models, questions)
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
        prog="python -m evals.chat",
        description="Index the test documents, answer the questions about them and score the answers. "
        "With a local model everything runs on free local models. With any other model this makes paid calls.",
    )
    parser.add_argument("model", help="chat model id, such as gpt-6-luna or qwen3:4b")
    parser.add_argument("--parser", choices=PARSER_PAIRS, default="pdfium", help="what reads the files")
    parser.add_argument("--questions", nargs="+", metavar="ID", help="ask only these questions")
    parser.add_argument("--retrieval-only", action="store_true", help="stop after search: no answers, no judge")
    parser.add_argument("--reindex", action="store_true", help="index every document again, even if unchanged")
    parser.add_argument("--compare", type=Path, metavar="FILE", help="results file of an earlier run")
    parser.add_argument("--resume", type=Path, metavar="FILE", help="results file of a stopped run to finish")
    return parser.parse_args(arguments)


def choose_models(name: str, is_retrieval_only: bool) -> EvalModels:
    model = find_available_chat_model(name)
    if model is None:
        raise EvalError(UNAVAILABLE_ERROR.format(model=name))
    keys = {"VOYAGE_API_KEY": settings.voyage_api_key}
    if not is_retrieval_only:
        keys["OPENROUTER_API_KEY"] = settings.openrouter_api_key
    if not model.is_local and None in keys.values():
        raise EvalError(MISSING_KEY_ERROR.format(names=" and ".join(keys)))

    provider = "ollama" if model.is_local else "voyage"
    settings.embedding_provider = provider
    settings.rerank_provider = provider
    judge = None if is_retrieval_only else get_judge(model.is_local)
    return EvalModels(chat_model=model, ai=get_chat_ai(), judge=judge)


def evaluate(db: Session, options: Namespace, models: EvalModels, questions: list[Question]) -> Run:
    resumed = read_run(options.resume) if options.resume else None
    if resumed is not None:
        check_same_run(resumed, models, options.parser)
    question_ids = choose_question_ids(options.questions, questions)

    indexing = choose_indexing_ai(models)
    library = open_library(db, options.parser, indexing.embedder)
    documents = index_library(db, library, indexing, MAX_USD, options.reindex)
    info = describe_new_run(options.parser, models, indexing, question_ids, documents)
    run = resumed or start_run(RESULTS_DIRECTORY, info)

    waiting = set(run.info.question_ids) - set(run.results)
    ask_all(db, library, models, run, [question for question in questions if question.id in waiting])
    return run


def choose_indexing_ai(models: EvalModels) -> IndexingAi:
    image_model = None if models.chat_model.is_local else find_cheapest_image_model()
    return IndexingAi(models.ai.retrieval.embedder, image_model, models.ai.provider_for)


def describe_new_run(
    parser: str,
    models: EvalModels,
    indexing: IndexingAi,
    question_ids: list[str],
    documents: list[IndexedDocument],
) -> RunInfo:
    was_indexed = any(document.seconds is not None for document in documents)
    return RunInfo(
        run_at=datetime.now(UTC),
        parser=parser,
        model=models.chat_model.id,
        embedding_model=models.ai.retrieval.embedder.model_name,
        reranker_model=models.ai.retrieval.reranker.model_name,
        judge_model=models.judge.model_name if models.judge else None,
        chat_prompt=CHAT_PROMPT_VERSION,
        understanding_prompt=UNDERSTANDING_PROMPT_VERSION,
        image_model=indexing.image_model.id if indexing.image_model else None,
        figure_prompt=FIGURE_PROMPT_VERSION if indexing.image_model else None,
        questions_file=QUESTIONS_FILE.name,
        question_ids=question_ids,
        documents=documents,
        peak_memory_mb=peak_memory_mb() if was_indexed else None,
    )


def check_same_run(run: Run, models: EvalModels, parser: str) -> None:
    if run.info.is_retrieval_only != (models.judge is None):
        raise EvalError(f"{run.path.name} can only be resumed with the same choice of --retrieval-only.")
    if (run.info.model, run.info.parser, run.info.questions_file) != (
        models.chat_model.id,
        parser,
        QUESTIONS_FILE.name,
    ):
        raise EvalError(
            f"{run.path.name} is a run of {run.info.model} with the {run.info.parser} parser "
            f"on {run.info.questions_file}. Resume it with the same ones."
        )


def choose_question_ids(chosen: list[str] | None, questions: list[Question]) -> list[str]:
    ids = [question.id for question in questions]
    unknown = sorted(set(chosen or []) - set(ids))
    if unknown:
        raise EvalError(f"No such questions: {', '.join(unknown)}")
    if chosen:
        return [question_id for question_id in ids if question_id in chosen]
    return ids


def ask_all(db: Session, library: Library, models: EvalModels, run: Run, questions: list[Question]) -> None:
    for position, question in enumerate(questions, start=1):
        if run.spent_usd >= MAX_USD:
            print(f"Stopped at the ${MAX_USD} cap with {len(questions) - position + 1} questions left.")
            return
        try:
            check_global_limit(db, models.chat_model.is_local)
            result = trace_question(run, question, partial(ask, db, library, models, question))
        except EvalError as error:
            raise EvalError(f"{error}\nFinish the run by adding --resume {run.path}") from None
        run.save(result)
        print(f"{position}/{len(questions)} {question.id}: {describe(run, question, result)}")


def describe(run: Run, question: Question, result: Result) -> str:
    words = {True: "yes", False: "no", None: "–"}
    scores = score_question(run, question)
    found = f"evidence found {words[scores.hit if scores else None]}"
    return found if run.info.is_retrieval_only else f"{found}, correct {words[result.is_correct]}"
