import argparse
import sys
from pathlib import Path

from app.core.db import open_session
from evals.questions.cases import QUESTIONS_FILE, read_questions
from evals.retrieval.chunks import list_unreadable
from evals.retrieval.report import print_comparison, print_report
from evals.retrieval.results import read_retrieval_run
from evals.shared.errors import EvalError
from evals.shared.limits import check_everything_is_local


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="python -m evals.retrieval.rescore",
        description="Score a saved retrieval run again with today's labels. No model is called.",
    )
    parser.add_argument("run", type=Path, metavar="FILE", help="results file of the run to score")
    parser.add_argument("--compare", type=Path, metavar="FILE", help="results file of an earlier run")
    options = parser.parse_args(arguments)
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        check_everything_is_local()
        questions = read_questions(QUESTIONS_FILE)
        run = read_retrieval_run(options.run)
        previous = read_retrieval_run(options.compare) if options.compare else None
        with open_session() as db:
            unreadable = list_unreadable(db, run, questions)
    except EvalError as error:
        sys.exit(str(error))

    print_report(run, questions, unreadable)
    if previous is not None:
        print_comparison(previous, run, questions)


if __name__ == "__main__":
    main()
