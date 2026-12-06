import re
from pathlib import Path

from rapidfuzz import fuzz

from app.features.indexing.chunking import IndexingError, read_pdf_pages
from evals.golden.sheet import GoldenError

MATCH_THRESHOLD = 90
TEXT_SUFFIXES = (".txt", ".md")
QUOTE_PREVIEW_CHARACTERS = 60
WHITESPACE = re.compile(r"\s+")


def load_corpus(directory: Path) -> dict[str, list[str]]:
    if not directory.is_dir():
        raise GoldenError(f"The corpus folder {directory} doesn't exist.")

    pages_by_document = {}
    for path in sorted(directory.iterdir()):
        suffix = path.suffix.lower()
        if suffix == ".pdf":
            pages = read_pdf(path)
        elif suffix in TEXT_SUFFIXES:
            pages = [path.read_text(encoding="utf-8-sig")]
        else:
            continue
        pages_by_document[path.name] = [normalize(page) for page in pages]
    return pages_by_document


def read_pdf(path: Path) -> list[str]:
    try:
        return read_pdf_pages(path.read_bytes())
    except IndexingError as error:
        raise GoldenError(f"{path.name}: {error}") from None


def match_spans(rows: list[dict], pages_by_document: dict[str, list[str]]) -> list[str]:
    misses = []
    for row in rows:
        for span in row["spans"]:
            pages = pages_by_document.get(span["document"], [])
            page_text = find_page(pages, span["page"])
            match = match_quote(span["quote"], page_text)
            if match is None:
                misses.append(describe_miss(row["id"], span))
                continue
            span["text"], span["match_score"] = match
    return misses


def find_page(pages: list[str], page: int | None) -> str | None:
    is_single_page_text = page is None and len(pages) == 1
    if is_single_page_text:
        return pages[0]
    if page is None or not 1 <= page <= len(pages):
        return None
    return pages[page - 1]


def match_quote(quote: str, page_text: str | None) -> tuple[str, float] | None:
    normalized_quote = normalize(quote)
    if not normalized_quote or not page_text:
        return None

    alignment = fuzz.partial_ratio_alignment(normalized_quote, page_text)
    if alignment is None or alignment.score < MATCH_THRESHOLD:
        return None
    matched_text = page_text[alignment.dest_start : alignment.dest_end]
    return matched_text, round(alignment.score, 1)


def describe_miss(question_id: str, span: dict) -> str:
    preview = span["quote"][:QUOTE_PREVIEW_CHARACTERS]
    page = f"p.{span['page']}" if span["page"] is not None else "(no page)"
    return f"{question_id}  {span['document']} {page}  {preview!r}"


def normalize(text: str) -> str:
    return WHITESPACE.sub(" ", text).strip().lower()
