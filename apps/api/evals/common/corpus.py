from collections import Counter
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.models import Document
from evals.common.experiment import EvalError

CORPUS_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "corpus"
GOLDEN_PREFIX = "golden_"


def choose_corpus(golden: Path, corpus: Path | None) -> Path:
    if corpus is not None:
        return corpus
    version = golden.stem.removeprefix(GOLDEN_PREFIX)
    return CORPUS_DIRECTORY / version


def check_library(db: Session, user_id: UUID, corpus: Path) -> None:
    expected = corpus_documents(corpus)
    titles = library_titles(db, user_id)
    counts = Counter(titles)

    extra = sorted(set(titles) - expected)
    missing = sorted(expected - set(titles))
    duplicated = sorted(title for title, count in counts.items() if count > 1)
    problems = describe("Not in the corpus", extra)
    problems += describe("Missing from the library", missing)
    problems += describe("Uploaded more than once", duplicated)
    if problems:
        listing = "\n".join(problems)
        raise EvalError(f"The eval user's library doesn't match {corpus}:\n{listing}")


def corpus_documents(corpus: Path) -> set[str]:
    if not corpus.is_dir():
        raise EvalError(f"The corpus folder {corpus} doesn't exist. Pass --corpus.")
    return {path.name for path in corpus.iterdir() if path.is_file() and not path.name.startswith(".")}


def library_titles(db: Session, user_id: UUID) -> list[str]:
    query = select(Document.title).where(Document.user_id == user_id)
    return list(db.scalars(query))


def describe(problem: str, titles: list[str]) -> list[str]:
    return [f"  {problem}: {title}" for title in titles]
