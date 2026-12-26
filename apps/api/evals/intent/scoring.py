from app.features.chat.quiz_request import build_quiz_request
from app.features.chat.understand import Understanding
from evals.intent.cases import Case

CHECKS = ["quiz", "answer", "pages", "topic"]


def score_case(case: Case, understanding: Understanding) -> dict[str, bool]:
    expected = case.expected
    scores = {"quiz": understanding.wants_quiz == expected.quiz}
    if not expected.quiz:
        return scores
    if not understanding.wants_quiz:
        return {**scores, "answer": False, "pages": False, "topic": False}

    request = build_quiz_request(understanding, case.message)
    pages = None
    if request.start_page is not None:
        pages = (request.start_page, request.end_page)
    scores["answer"] = bool(understanding.rest) == expected.answer
    scores["pages"] = pages == expected.pages
    scores["topic"] = matches_topic(expected.topic, request.topic)
    return scores


def matches_topic(expected: str | None, topic: str | None) -> bool:
    if expected is None or topic is None:
        return expected == topic
    return expected.casefold() in topic.casefold()


def summarize(scores: list[dict[str, bool]]) -> dict[str, dict[str, int]]:
    summary = {}
    for check in CHECKS:
        results = [row[check] for row in scores if check in row]
        summary[check] = {"passed": sum(results), "total": len(results)}
    return summary
