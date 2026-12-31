import argparse
import sys
from pathlib import Path

from app.core.db import open_session
from evals.chat.chunks import list_unreadable
from evals.chat.comparison import print_comparison
from evals.chat.errors import EvalError
from evals.chat.limits import check_everything_is_local
from evals.chat.report import print_report
from evals.chat.results import read_run
from evals.questions.cases import QUESTIONS_FILE, read_questions


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(
        prog="python -m evals.chat.rescore",
        description="Score a saved run again with today's labels. No model is called.",
    )
    parser.add_argument("run", type=Path, metavar="FILE", help="results file of the run to score")
    parser.add_argument("--compare", type=Path, metavar="FILE", help="results file of an earlier run")
    options = parser.parse_args(arguments)
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        check_everything_is_local()
        questions = read_questions(QUESTIONS_FILE)
        run = read_run(options.run)
        previous = read_run(options.compare) if options.compare else None
        with open_session() as db:
            unreadable = list_unreadable(db, run, questions)
    except EvalError as error:
        sys.exit(str(error))

    print_report(run, questions, unreadable)
    if previous is not None:
        print_comparison(previous, run, questions)


if __name__ == "__main__":
    main()
