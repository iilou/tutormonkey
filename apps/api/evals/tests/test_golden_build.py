import json

import pytest
from openpyxl import Workbook

from evals.golden.build import import_golden
from evals.golden.quotes import match_spans
from evals.golden.sheet import GoldenError

QUESTION_HEADER = ["id", "question", "answerable", "reference_answer", "tags", "split", "source"]
SPAN_HEADER = ["question_id", "document", "page", "quote", "grade"]
QUESTIONS = [
    ["q001", "What makes energy in a cell?", True, "Mitochondria.", "explanation", "dev", "claude"],
    ["q002", "Who discovered mitochondria?", False, "Not covered by the documents.", "unanswerable", "test", "human"],
    ["q003", "How do cells and leaves get energy?", True, "ATP and light.", "multi-hop;numeric", "test", "human"],
]
SPANS = [
    ["q001", "cells.txt", None, "The mitochondria is the powerhouse of the cell.", 2],
    ["q003", "cells.txt", None, "It makes ATP through respiration.", 2.0],
    ["q003", "leaves.md", None, "Chloroplasts capture light energy.", 2],
    ["q003", "leaves.md", None, "Leaves are green.", 1],
]


@pytest.fixture
def corpus(tmp_path):
    folder = tmp_path / "corpus"
    folder.mkdir()
    (folder / "cells.txt").write_text(
        "The mitochondria is the\npowerhouse of the cell.  It makes ATP through respiration.", encoding="utf-8"
    )
    (folder / "leaves.md").write_text("Chloroplasts capture light energy. Leaves are green.", encoding="utf-8")
    return folder


def build_sheet(path, questions=QUESTIONS, spans=SPANS):
    workbook = Workbook()
    question_sheet = workbook.active
    question_sheet.title = "questions"
    question_sheet.append(QUESTION_HEADER)
    for row in questions:
        question_sheet.append(row)
    span_sheet = workbook.create_sheet("spans")
    span_sheet.append(SPAN_HEADER)
    for row in spans:
        span_sheet.append(row)
    workbook.save(path)
    return path


def run_import(tmp_path, corpus, questions=QUESTIONS, spans=SPANS) -> list[dict]:
    sheet = build_sheet(tmp_path / "golden.xlsx", questions, spans)
    return import_golden(sheet, corpus, tmp_path / "golden" / "golden_v2.jsonl")


def test_valid_sheet_is_written_as_jsonl(tmp_path, corpus):
    run_import(tmp_path, corpus)

    lines = (tmp_path / "golden" / "golden_v2.jsonl").read_text(encoding="utf-8").splitlines()
    rows = [json.loads(line) for line in lines]
    assert [row["id"] for row in rows] == ["q001", "q002", "q003"]
    first_span = rows[0]["spans"][0]
    assert first_span["text"] == "the mitochondria is the powerhouse of the cell."
    assert first_span["match_score"] == 100
    assert first_span["page"] is None
    assert rows[1]["spans"] == []
    assert rows[2]["tags"] == ["multi-hop", "numeric"]
    assert rows[2]["spans"][0]["grade"] == 2


def test_quotes_match_despite_case_spacing_and_small_typos(tmp_path, corpus):
    spans = [["q001", "cells.txt", None, "THE mitochondria is the  powerhouse of teh cell.", 2], *SPANS[1:]]

    rows = run_import(tmp_path, corpus, spans=spans)

    assert rows[0]["spans"][0]["text"].startswith("the mitochondria")
    assert 90 <= rows[0]["spans"][0]["match_score"] < 100


def test_quote_misses_fail_with_a_list(tmp_path, corpus):
    spans = [["q001", "cells.txt", None, "Ribosomes build proteins from amino acids.", 2], *SPANS[1:]]

    with pytest.raises(GoldenError) as error:
        run_import(tmp_path, corpus, spans=spans)

    assert "q001  cells.txt (no page)  'Ribosomes build" in str(error.value)


def test_pdf_quotes_are_matched_on_their_page():
    rows = [{"id": "q001", "spans": [{"document": "a.pdf", "page": 2, "quote": "Second page", "grade": 2}]}]
    wrong_page = [{"id": "q002", "spans": [{"document": "a.pdf", "page": 1, "quote": "Second page", "grade": 2}]}]
    pages = {"a.pdf": ["first page text", "second page text"]}

    assert match_spans(rows, pages) == []
    assert rows[0]["spans"][0]["text"] == "second page"
    assert len(match_spans(wrong_page, pages)) == 1


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"tags": "explanation;vibes"}, "unknown tag 'vibes'"),
        ({"split": "train"}, "split must be dev or test"),
        ({"answerable": "maybe"}, "answerable must be TRUE or FALSE"),
        ({"split": "test"}, "must be written by a human"),
        ({"tags": "multi-hop"}, "needs at least two spans graded 2"),
        ({"answerable": False}, "has the single tag 'unanswerable'"),
    ],
)
def test_bad_question_rows_are_reported(tmp_path, corpus, change, message):
    first = dict(zip(QUESTION_HEADER, QUESTIONS[0], strict=True)) | change
    questions = [list(first.values()), *QUESTIONS[1:]]

    with pytest.raises(GoldenError, match=message):
        run_import(tmp_path, corpus, questions=questions)


@pytest.mark.parametrize(
    ("spans", "message"),
    [
        ([["q002", "cells.txt", None, "It makes ATP.", 2], *SPANS], "unanswerable row has no spans"),
        ([["q001", "cells.txt", None, "The mitochondria", 1], *SPANS[1:]], "at least one span graded 2"),
        ([["q999", "cells.txt", None, "The mitochondria", 2], *SPANS], "no question has id 'q999'"),
        ([["q001", "missing.pdf", 1, "The mitochondria", 2], *SPANS], "'missing.pdf' is not in the corpus folder"),
        ([["q001", "cells.txt", "first", "The mitochondria", 2], *SPANS], "page must be a number"),
        ([["q001", "cells.txt", None, "The mitochondria", 3], *SPANS], "grade must be 1 or 2"),
    ],
)
def test_bad_span_rows_are_reported(tmp_path, corpus, spans, message):
    with pytest.raises(GoldenError, match=message):
        run_import(tmp_path, corpus, spans=spans)


def test_agent_rows_can_be_allowed_in_every_split_and_tag(tmp_path, corpus):
    questions = [[*row[:6], "claude"] for row in QUESTIONS]
    sheet = build_sheet(tmp_path / "golden.xlsx", questions)

    with pytest.raises(GoldenError, match="must be written by a human"):
        import_golden(sheet, corpus, tmp_path / "out.jsonl")
    rows = import_golden(sheet, corpus, tmp_path / "out.jsonl", allow_agent_rows=True)

    assert [row["source"] for row in rows] == ["claude", "claude", "claude"]


def test_every_problem_is_reported_at_once(tmp_path, corpus):
    questions = [*QUESTIONS, QUESTIONS[0]]
    spans = [["q001", "cells.txt", None, "The mitochondria", 7], *SPANS]

    with pytest.raises(GoldenError) as error:
        run_import(tmp_path, corpus, questions=questions, spans=spans)

    assert "used 2 times" in str(error.value)
    assert "grade must be 1 or 2" in str(error.value)


def test_missing_sheet_and_corpus_are_reported(tmp_path, corpus):
    workbook = Workbook()
    workbook.active.title = "questions"
    workbook.active.append(QUESTION_HEADER)
    workbook.save(tmp_path / "only_questions.xlsx")

    with pytest.raises(GoldenError, match="no 'spans' sheet"):
        import_golden(tmp_path / "only_questions.xlsx", corpus, tmp_path / "out.jsonl")
    with pytest.raises(GoldenError, match="doesn't exist"):
        import_golden(tmp_path / "only_questions.xlsx", tmp_path / "nowhere", tmp_path / "out.jsonl")
