import re
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

import pypdfium2 as pdfium

TocStatus = Literal["accepted", "rejected", "missing", "error"]

MAX_LEVEL = 3
MIN_ENTRIES = 2
HEADING_LINES = 10
TITLE_MATCH_PERCENT = 70
ACCEPTED_PERCENT = 80
LABEL_WORDS = {"chapter", "part", "section", "appendix", "lecture"}
ROMAN_NUMERAL = re.compile(r"(x{0,3})(ix|iv|v?i{0,3})")
PUNCTUATION = re.compile(r"[^\w\s]|_")


@dataclass(frozen=True)
class OutlineEntry:
    level: int
    title: str
    page: int


def read_outline(document: pdfium.PdfDocument) -> list[OutlineEntry]:
    page_count = len(document)
    entries = []
    for bookmark in document.get_toc(max_depth=MAX_LEVEL):
        title = (bookmark.get_title() or "").strip()
        page = bookmark_page(bookmark)
        is_in_document = page is not None and 1 <= page <= page_count
        if title and is_in_document:
            entries.append(OutlineEntry(bookmark.level + 1, title, page))
    return entries


def judge_outline(entries: list[OutlineEntry], read_page: Callable[[int], str], page_count: int) -> TocStatus:
    if len(entries) < MIN_ENTRIES:
        return "missing"

    top_level = min(entry.level for entry in entries)
    top_entries = [entry for entry in entries if entry.level == top_level]
    results = [check_entry(entry, read_page, page_count) for entry in top_entries]
    checked = [result for result in results if result is not None]
    if not checked:
        return "accepted"

    passed = sum(checked)
    if passed * 100 >= len(checked) * ACCEPTED_PERCENT:
        return "accepted"
    return "rejected"


def check_entry(entry: OutlineEntry, read_page: Callable[[int], str], page_count: int) -> bool | None:
    words = set(title_words(entry.title))
    if not words:
        return None

    candidate_pages = [entry.page]
    if entry.page < page_count:
        candidate_pages.append(entry.page + 1)

    has_text = False
    for page_number in candidate_pages:
        page_text = read_page(page_number)
        if page_text.strip():
            has_text = True
        if is_title_on_page(words, page_text):
            return True

    if not has_text:
        return None
    return False


def title_words(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFKC", text).lower()
    spaced = PUNCTUATION.sub(" ", normalized)
    return [word for word in spaced.split() if is_title_word(word)]


def is_title_word(word: str) -> bool:
    if word.isdigit():
        return False
    if ROMAN_NUMERAL.fullmatch(word):
        return False
    return word not in LABEL_WORDS


def is_title_on_page(words: set[str], page_text: str) -> bool:
    lines = [line for line in page_text.splitlines() if line.strip()]
    heading_words = set(title_words(" ".join(lines[:HEADING_LINES])))
    matched = len(words & heading_words)
    return matched * 100 >= len(words) * TITLE_MATCH_PERCENT


def bookmark_page(bookmark: pdfium.PdfBookmark) -> int | None:
    destination = bookmark.get_dest()
    if destination is None:
        return None
    index = destination.get_index()
    if index is None:
        return None
    return index + 1
