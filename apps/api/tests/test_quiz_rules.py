from random import Random

import pytest

from app.features.quizzes.questions import InvalidReply, build_question
from app.features.quizzes.replies import GraderReply, WriterReply
from app.features.quizzes.verdict import build_feedback, check_option, decide_verdict


def points(count: int, source_id: str = "S1", text: str = "Splits keep it even") -> list[dict]:
    return [{"text": f"{text}", "source_id": source_id} for _ in range(count)]


SHORT = {
    "decision": "ask",
    "kind": "short_answer",
    "question": "Why does a split keep a B-tree balanced?",
    "correct_answer": None,
    "wrong_answers": [],
    "explanation": None,
    "source_id": None,
    "key_points": points(2),
}
CHOICE = {
    "decision": "ask",
    "kind": "multiple_choice",
    "question": "Where does the middle key go in a split?",
    "correct_answer": "It moves up",
    "wrong_answers": ["It is deleted", "It stays", "It moves to the root"],
    "explanation": "The middle key moves to the parent.",
    "source_id": "S1",
    "key_points": [],
}
ANSWER_KEY = {
    "key_points": [
        {"id": "K1", "text": "Splits keep it even", "source_id": "S1"},
        {"id": "K2", "text": "The middle key moves up", "source_id": "S2"},
    ]
}


def writer_reply(base: dict, **changes) -> WriterReply:
    return WriterReply.model_validate({**base, **changes})


def mark(key_point_id: str, value: str, phrase: str | None = None, note: str | None = None) -> dict:
    return {"key_point_id": key_point_id, "mark": value, "answer_phrase": phrase, "note": note}


def claim(source_id: str = "S1", contradicts: str | None = None) -> dict:
    return {
        "claim": "Leaves differ in depth",
        "correction": "All leaves share a depth.",
        "source_id": source_id,
        "contradicts_key_point_id": contradicts,
    }


def grader_reply(marks: list[dict], claims: list[dict] | None = None) -> GraderReply:
    return GraderReply.model_validate({"marks": marks, "incorrect_claims": claims or []})


def grade(marks: list[dict], claims: list[dict] | None = None, answer: str = "") -> tuple[dict, bool]:
    return build_feedback(grader_reply(marks, claims), ANSWER_KEY, {"S1", "S2"}, answer)


def test_enum_values_ignore_case():
    reply = writer_reply(SHORT, decision="ASK", kind="Short_Answer")

    assert reply.decision == "ask"
    assert reply.kind == "short_answer"


@pytest.mark.parametrize("reply_type", [WriterReply, GraderReply])
def test_every_schema_object_is_strict(reply_type):
    schema = reply_type.model_json_schema()

    for part in [schema, *schema["$defs"].values()]:
        assert part["additionalProperties"] is False
        assert set(part["required"]) == set(part["properties"])


def test_multiple_choice_is_shuffled_and_keeps_its_right_answer():
    drafts = [build_question(writer_reply(CHOICE), {"S1"}, Random(seed)) for seed in range(40)]

    assert {draft.answer_key["correct_option_id"] for draft in drafts} == {"A", "B", "C", "D"}
    for draft in drafts:
        texts = {option["id"]: option["text"] for option in draft.answer_key["options"]}
        assert list(texts) == ["A", "B", "C", "D"]
        assert texts[draft.answer_key["correct_option_id"]] == "It moves up"
        assert draft.answer_key["explanation"] == "The middle key moves to the parent."
        assert draft.answer_key["source_id"] == "S1"


def test_key_points_get_ids_in_order():
    key_points = [
        {"text": " First ", "source_id": "S1"},
        {"text": "Second", "source_id": "S2"},
    ]

    draft = build_question(writer_reply(SHORT, key_points=key_points), {"S1", "S2"}, Random(0))

    assert draft.kind == "short_answer"
    assert draft.question == "Why does a split keep a B-tree balanced?"
    assert draft.answer_key == {
        "key_points": [
            {"id": "K1", "text": "First", "source_id": "S1"},
            {"id": "K2", "text": "Second", "source_id": "S2"},
        ]
    }


@pytest.mark.parametrize(
    "changes",
    [
        {"question": "  "},
        {"question": None},
        {"kind": None},
        {"key_points": points(1)},
        {"key_points": points(5)},
        {"key_points": points(2, source_id="S9")},
        {"key_points": points(2, text=" ")},
    ],
)
def test_bad_short_answer_questions_are_rejected(changes):
    with pytest.raises(InvalidReply):
        build_question(writer_reply(SHORT, **changes), {"S1"}, Random(0))


@pytest.mark.parametrize(
    "changes",
    [
        {"wrong_answers": ["a", "b"]},
        {"wrong_answers": ["a", "b", "c", "d"]},
        {"wrong_answers": ["a", "b", " IT  MOVES UP "]},
        {"wrong_answers": ["a", "b", ""]},
        {"correct_answer": None},
        {"explanation": None},
        {"source_id": "S9"},
        {"source_id": None},
    ],
)
def test_bad_multiple_choice_questions_are_rejected(changes):
    with pytest.raises(InvalidReply):
        build_question(writer_reply(CHOICE, **changes), {"S1"}, Random(0))


@pytest.mark.parametrize(
    ("marks", "claims", "expected"),
    [
        (["full", "full"], [], "correct"),
        (["full", "full"], [None], "partial"),
        (["full", "full"], ["K1"], "incorrect"),
        (["missing", "missing"], [], "incorrect"),
        (["partial", "missing"], [], "partial"),
        (["partial", "partial"], [], "partial"),
        (["full", "missing"], [], "partial"),
        (["full", "missing"], ["K2"], "incorrect"),
    ],
)
def test_verdict_rule(marks, claims, expected):
    feedback, _ = grade(
        [mark(f"K{index}", value) for index, value in enumerate(marks, start=1)],
        [claim(contradicts=key_point_id) for key_point_id in claims],
    )

    assert decide_verdict(feedback) == expected


@pytest.mark.parametrize("ids", [["K1"], ["K1", "K1"], ["K1", "K3"], ["K1", "K2", "K2"]])
def test_grades_need_one_mark_per_key_point(ids):
    with pytest.raises(InvalidReply):
        grade([mark(key_point_id, "full") for key_point_id in ids])


def test_marks_are_saved_in_key_point_order():
    feedback, _ = grade([mark("K2", "full"), mark("K1", "missing")])

    assert [item["key_point_id"] for item in feedback["marks"]] == ["K1", "K2"]


@pytest.mark.parametrize("bad_claim", [claim(source_id="S9"), claim(contradicts="K9")])
def test_claims_must_name_real_sources_and_key_points(bad_claim):
    with pytest.raises(InvalidReply):
        grade([mark("K1", "full"), mark("K2", "full")], [bad_claim])


def test_a_quote_from_the_answer_is_kept():
    feedback, was_dropped = grade(
        [mark("K1", "full", "splits keep it even"), mark("K2", "missing")],
        answer="Splits  keep it\neven",
    )

    assert feedback["marks"][0]["answer_phrase"] == "splits keep it even"
    assert not was_dropped


def test_a_quote_that_is_not_in_the_answer_is_dropped():
    feedback, was_dropped = grade(
        [mark("K1", "partial", "keeps balance", "Say why."), mark("K2", "missing")],
        answer="Splits keep it even",
    )

    assert feedback["marks"][0] == mark("K1", "partial", None, "Say why.")
    assert was_dropped


def test_missing_marks_have_no_quote_and_full_marks_have_no_note():
    feedback, was_dropped = grade(
        [mark("K1", "full", "even", "Nice."), mark("K2", "missing", "even", "Not mentioned.")],
        answer="even",
    )

    assert feedback["marks"] == [mark("K1", "full", "even", None), mark("K2", "missing", None, "Not mentioned.")]
    assert not was_dropped


def test_options_are_checked_against_the_key():
    answer_key = {"correct_option_id": "C"}

    assert check_option(answer_key, "C") == "correct"
    assert check_option(answer_key, "A") == "incorrect"
