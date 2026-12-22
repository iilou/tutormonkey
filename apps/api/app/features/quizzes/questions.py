from dataclasses import dataclass
from random import Random

from app.features.quizzes.replies import WriterReply

OPTION_IDS = ["A", "B", "C", "D"]
MIN_KEY_POINTS = 2
MAX_KEY_POINTS = 4


class InvalidReply(Exception):
    pass


@dataclass(frozen=True)
class QuestionDraft:
    kind: str
    question: str
    answer_key: dict


def build_question(reply: WriterReply, source_ids: set[str], random: Random) -> QuestionDraft:
    question = require_text(reply.question, "The question is blank.")
    if reply.kind == "multiple_choice":
        answer_key = build_options(reply, source_ids, random)
    elif reply.kind == "short_answer":
        answer_key = build_key_points(reply, source_ids)
    else:
        raise InvalidReply("The question has no kind.")
    return QuestionDraft(kind=reply.kind, question=question, answer_key=answer_key)


def build_options(reply: WriterReply, source_ids: set[str], random: Random) -> dict:
    correct = require_text(reply.correct_answer, "The correct answer is blank.")
    explanation = require_text(reply.explanation, "The explanation is blank.")
    check_source(reply.source_id, source_ids)

    texts = [correct]
    for wrong_answer in reply.wrong_answers:
        texts.append(require_text(wrong_answer, "An option is blank."))
    distinct_texts = {normalize(text) for text in texts}
    if len(texts) != len(OPTION_IDS) or len(distinct_texts) != len(OPTION_IDS):
        raise InvalidReply("A multiple choice question needs four different options.")

    random.shuffle(texts)
    options = [{"id": option_id, "text": text} for option_id, text in zip(OPTION_IDS, texts, strict=True)]
    return {
        "options": options,
        "correct_option_id": OPTION_IDS[texts.index(correct)],
        "explanation": explanation,
        "source_id": reply.source_id,
    }


def build_key_points(reply: WriterReply, source_ids: set[str]) -> dict:
    if not MIN_KEY_POINTS <= len(reply.key_points) <= MAX_KEY_POINTS:
        raise InvalidReply("A short answer question needs two to four key points.")
    key_points = []
    for number, draft in enumerate(reply.key_points, start=1):
        check_source(draft.source_id, source_ids)
        text = require_text(draft.text, "A key point is blank.")
        key_points.append({"id": f"K{number}", "text": text, "source_id": draft.source_id})
    return {"key_points": key_points}


def require_text(text: str | None, message: str) -> str:
    cleaned = (text or "").replace("\x00", "").strip()
    if not cleaned:
        raise InvalidReply(message)
    return cleaned


def check_source(source_id: str | None, source_ids: set[str]) -> None:
    if source_id not in source_ids:
        raise InvalidReply("The reply cites a passage it wasn't given.")


def normalize(text: str) -> str:
    return " ".join(text.split()).casefold()
