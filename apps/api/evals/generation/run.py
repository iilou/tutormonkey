import argparse
import sys
from argparse import Namespace
from datetime import UTC, datetime
from pathlib import Path

from langfuse import Langfuse
from sqlalchemy.orm import Session

from app.core import tracing
from app.core.ai.chat.base import get_chat_provider
from app.core.ai.judges.base import get_judge
from app.core.ai.judges.prompts import JUDGE_PROMPT_VERSIONS
from app.core.config import settings
from app.core.db import open_session
from app.features.chat.prompt import CHAT_PROMPT_VERSION
from evals.generation.answering import AnswerModels, answer_question
from evals.generation.judging import main_criterion
from evals.generation.report import print_comparison, print_report
from evals.generation.results import Answer, GenerationInfo, GenerationRun, read_generation_run
from evals.questions.cases import QUESTIONS_FILE, Question, read_questions
from evals.retrieval.results import RetrievalRun, read_retrieval_run
from evals.shared.asking import ask_remaining, choose_question_ids
from evals.shared.errors import EvalError
from evals.shared.experiments import Experiment, describe_question, open_dataset
from evals.shared.library import identify_user
from evals.shared.limits import check_everything_is_local, check_tracing
from evals.shared.models import choose_chat_model
from evals.shared.run_files import Run

RESULTS_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "results" / "generation"


def main(arguments: list[str] | None = None) -> None:
    options = read_options(arguments)
    sys.stdout.reconfigure(encoding="utf-8")
    settings.personal_credits_enabled = False
    langfuse = tracing.start_tracing()
    try:
        check_everything_is_local()
        check_tracing(langfuse)
        questions = read_questions(QUESTIONS_FILE)
        previous = read_generation_run(options.compare) if options.compare else None
        retrieval = read_retrieval_run(options.retrieval)
        models = choose_models(options.model)
        with open_session() as db:
            run = evaluate(db, langfuse, options, models, retrieval, questions)
    except EvalError as error:
        sys.exit(str(error))
    finally:
        langfuse.flush()

    print_report(run, questions)
    if previous is not None:
        print_comparison(previous, run, questions)
    print(f"\nSaved {run.path}")


def read_options(arguments: list[str] | None) -> Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m evals.generation",
        description="Answer the questions from the passages of a saved retrieval run and judge the answers. "
        "With a local model everything runs on free local models. With any other model this makes paid calls.",
    )
    parser.add_argument("model", help="chat model that answers, such as gpt-6-luna or qwen3:4b")
    parser.add_argument("retrieval", type=Path, metavar="RETRIEVAL_FILE", help="results file from evals.retrieval")
    parser.add_argument("--questions", nargs="+", metavar="ID", help="answer only these questions")
    parser.add_argument("--compare", type=Path, metavar="FILE", help="results file of an earlier run")
    parser.add_argument("--resume", type=Path, metavar="FILE", help="results file of a stopped run to finish")
    return parser.parse_args(arguments)


def choose_models(name: str) -> AnswerModels:
    model = choose_chat_model(name, "OPENROUTER_API_KEY")
    return AnswerModels(chat_model=model, provider=get_chat_provider(model), judge=get_judge(model.is_local))


def evaluate(
    db: Session,
    langfuse: Langfuse,
    options: Namespace,
    models: AnswerModels,
    retrieval: RetrievalRun,
    questions: list[Question],
) -> GenerationRun:
    searched = [question for question in questions if question.id in retrieval.results]
    if retrieval.info.questions_file != QUESTIONS_FILE.name or not searched:
        raise EvalError(f"{retrieval.path.name} has no searches for {QUESTIONS_FILE.name}. Run evals.retrieval again.")
    question_ids = choose_question_ids(options.questions, searched)
    info = GenerationInfo(
        run_at=datetime.now(UTC),
        questions_file=QUESTIONS_FILE.name,
        question_ids=question_ids,
        retrieval_file=retrieval.path.name,
        parser=retrieval.info.parser,
        model=models.chat_model.id,
        judge_model=models.judge.model_name,
        chat_prompt=CHAT_PROMPT_VERSION,
        judge_prompts=JUDGE_PROMPT_VERSIONS,
    )
    if options.resume:
        run = read_generation_run(options.resume)
        check_same_run(run, info)
    else:
        run = Run.start(RESULTS_DIRECTORY, f"{info.parser}_{info.model}", info)

    items = open_dataset(langfuse, QUESTIONS_FILE, [describe_question(question) for question in questions])
    experiment = describe_experiment(run)
    _, user_id = identify_user(retrieval.info.parser, retrieval.info.embedding_model)

    def ask(question: Question) -> Answer:
        found = retrieval.results[question.id]
        return answer_question(db, user_id, models, experiment, items[question.id], question, found)

    ask_remaining(db, run, questions, ask, describe_answer, models.chat_model.is_local)
    return run


def check_same_run(run: GenerationRun, info: GenerationInfo) -> None:
    fields = ("model", "retrieval_file", "questions_file", "chat_prompt", "judge_model", "judge_prompts")
    if any(getattr(run.info, name) != getattr(info, name) for name in fields):
        raise EvalError(
            f"{run.path.name} is a run of {run.info.model} with {run.info.chat_prompt} on "
            f"{run.info.retrieval_file}, judged by {run.info.judge_model}. "
            "Resume it with the same ones and the same judge rules."
        )


def describe_experiment(run: GenerationRun) -> Experiment:
    info = run.info
    metadata = {
        "model": info.model,
        "chat_prompt": info.chat_prompt,
        "judge_model": info.judge_model,
        **{f"{criterion}_prompt": version for criterion, version in info.judge_prompts.items()},
        "parser": info.parser,
        "retrieval_file": info.retrieval_file,
    }
    return Experiment("generation", run.path.stem, metadata)


def describe_answer(question: Question, answer: Answer) -> str:
    words = {True: "right", False: "wrong", None: "not judged"}
    return words[answer.passed(main_criterion(question))]
