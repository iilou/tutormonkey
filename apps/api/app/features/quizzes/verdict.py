from typing import Literal

from app.features.quizzes.questions import InvalidReply, check_source, normalize, require_text
from app.features.quizzes.replies import GraderReply, IncorrectClaimDraft, MarkDraft

Verdict = Literal["correct", "partial", "incorrect"]


def build_feedback(
    reply: GraderReply,
    answer_key: dict,
    source_ids: set[str],
    answer: str,
) -> tuple[dict, bool]:
    key_point_ids = [key_point["id"] for key_point in answer_key["key_points"]]
    marked_ids = sorted(draft.key_point_id for draft in reply.marks)
    if marked_ids != key_point_ids:
        raise InvalidReply("The grade needs one mark for each key point.")

    marks = []
    was_quote_dropped = False
    for draft in sorted(reply.marks, key=lambda draft: draft.key_point_id):
        phrase = find_phrase(draft, answer)
        if draft.mark != "missing" and draft.answer_phrase and phrase is None:
            was_quote_dropped = True
        marks.append(build_mark(draft, phrase))

    incorrect_claims = [build_claim(draft, key_point_ids, source_ids) for draft in reply.incorrect_claims]
    return {"marks": marks, "incorrect_claims": incorrect_claims}, was_quote_dropped


def decide_verdict(feedback: dict) -> Verdict:
    marks = [mark["mark"] for mark in feedback["marks"]]
    claims = feedback["incorrect_claims"]
    contradicts_a_key_point = any(claim["contradicts_key_point_id"] for claim in claims)
    is_all_missing = all(mark == "missing" for mark in marks)
    is_all_full = all(mark == "full" for mark in marks)
    if is_all_missing or contradicts_a_key_point:
        return "incorrect"
    if is_all_full and not claims:
        return "correct"
    return "partial"


def check_option(answer_key: dict, option_id: str) -> Verdict:
    if option_id == answer_key["correct_option_id"]:
        return "correct"
    return "incorrect"


def find_phrase(draft: MarkDraft, answer: str) -> str | None:
    if draft.mark == "missing" or not draft.answer_phrase:
        return None
    phrase = normalize(draft.answer_phrase)
    if not phrase or phrase not in normalize(answer):
        return None
    return draft.answer_phrase.strip()


def build_mark(draft: MarkDraft, phrase: str | None) -> dict:
    note = None
    if draft.mark != "full" and draft.note:
        note = draft.note.replace("\x00", "").strip() or None
    return {
        "key_point_id": draft.key_point_id,
        "mark": draft.mark,
        "answer_phrase": phrase,
        "note": note,
    }


def build_claim(draft: IncorrectClaimDraft, key_point_ids: list[str], source_ids: set[str]) -> dict:
    check_source(draft.source_id, source_ids)
    contradicted = draft.contradicts_key_point_id
    if contradicted is not None and contradicted not in key_point_ids:
        raise InvalidReply("A correction names a key point that doesn't exist.")
    return {
        "claim": require_text(draft.claim, "An incorrect claim is blank."),
        "correction": require_text(draft.correction, "A correction is blank."),
        "source_id": draft.source_id,
        "contradicts_key_point_id": contradicted,
    }
