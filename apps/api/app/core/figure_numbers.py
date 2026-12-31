import re

LABEL = r"\bfig(?:ure|s|ures)?\b\.?\s*"
NUMBER = r"(\d+(?:[.\-–]\d+)*)([a-z])?\b"
FIGURE_LABEL = re.compile(LABEL + NUMBER, re.IGNORECASE)
CAPTION_START = re.compile(r"\s*" + FIGURE_LABEL.pattern + r"[.:]?\s*", re.IGNORECASE)
SEPARATOR = re.compile(r"[\-–]")


def find_figure_numbers(text: str) -> list[str]:
    return list(dict.fromkeys(join_number(match) for match in FIGURE_LABEL.finditer(text)))


def split_caption(text: str) -> tuple[str | None, str]:
    match = CAPTION_START.match(text)
    if match is None:
        return None, text.strip()
    return join_number(match), text[match.end() :].strip()


def without_part(number: str) -> str:
    return number.rstrip("abcdefghijklmnopqrstuvwxyz")


def join_number(match: re.Match[str]) -> str:
    digits, part = match.groups()
    return SEPARATOR.sub(".", digits) + (part or "").lower()
