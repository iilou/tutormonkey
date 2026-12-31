import re
import unicodedata

from app.core.figure_numbers import split_caption
from evals.questions.cases import Evidence, Figure
from evals.retrieval.results import Passage

QUOTE_SHARE = 0.8
WORD = re.compile(r"[^\W_]+")


def holds(passage: Passage, evidence: Evidence) -> bool:
    if (passage.document, passage.page) != (evidence.document, evidence.page):
        return False
    if isinstance(evidence, Figure):
        return passage.is_figure and is_same_number(evidence.figure, split_caption(passage.text)[0])
    return share_of_words(evidence.quote, passage.text) >= QUOTE_SHARE


def is_same_number(wanted: str | None, found: str | None) -> bool:
    return wanted is None or found is None or wanted == found


def share_of_words(quote: str, text: str) -> float:
    wanted = split_words(quote)
    found = split_words(text)
    longest = [0] * (len(found) + 1)
    for word in wanted:
        before = 0
        for position, other in enumerate(found, start=1):
            above = longest[position]
            longest[position] = before + 1 if word == other else max(above, longest[position - 1])
            before = above
    return longest[-1] / len(wanted)


def split_words(text: str) -> list[str]:
    return WORD.findall(unicodedata.normalize("NFKC", text).casefold())
