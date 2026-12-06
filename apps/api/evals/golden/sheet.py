from collections import Counter
from pathlib import Path

from openpyxl import load_workbook

TAGS = ("explanation", "multi-hop", "exact-term", "paraphrase", "numeric", "unanswerable")
HUMAN_ONLY_TAGS = ("unanswerable", "multi-hop")
SPLITS = ("dev", "test")
SOURCES = ("human", "claude", "gpt")
GRADES = (1, 2)
ESSENTIAL_GRADE = 2
QUESTION_COLUMNS = ("id", "question", "answerable", "reference_answer", "tags", "split", "source")
SPAN_COLUMNS = ("question_id", "document", "page", "quote", "grade")


class GoldenError(Exception):
    pass


def read_sheet(path: Path, corpus_documents: set[str], allow_agent_rows: bool = False) -> list[dict]:
    workbook = load_workbook(path, read_only=True, data_only=True)
    errors: list[str] = []
    questions = [to_question(row, errors) for row in read_rows(workbook, "questions", QUESTION_COLUMNS, errors)]
    spans = [to_span(row, errors) for row in read_rows(workbook, "spans", SPAN_COLUMNS, errors)]
    workbook.close()

    attach_spans(questions, spans, corpus_documents, errors)
    check_unique_ids(questions, errors)
    for question in questions:
        check_question(question, errors)
        if not allow_agent_rows:
            check_author(question, errors)

    if errors:
        raise GoldenError("The sheet has problems:\n" + "\n".join(errors))
    return questions


def read_rows(workbook, sheet_name: str, columns: tuple[str, ...], errors: list[str]) -> list[dict]:
    if sheet_name not in workbook.sheetnames:
        errors.append(f"The workbook has no '{sheet_name}' sheet.")
        return []

    lines = workbook[sheet_name].iter_rows(values_only=True)
    header = [str(cell or "").strip().lower() for cell in next(lines, ())]
    missing = [column for column in columns if column not in header]
    if missing:
        errors.append(f"The '{sheet_name}' sheet is missing columns: {', '.join(missing)}.")
        return []

    rows = []
    for line_number, cells in enumerate(lines, start=2):
        is_blank = all(cell is None or str(cell).strip() == "" for cell in cells)
        if is_blank:
            continue
        row = {column: cells[header.index(column)] for column in columns}
        row["line"] = f"{sheet_name} row {line_number}"
        rows.append(row)
    return rows


def to_question(row: dict, errors: list[str]) -> dict:
    tags = [tag.strip().lower() for tag in text(row["tags"]).split(";") if tag.strip()]
    question = {
        "id": text(row["id"]),
        "question": text(row["question"]),
        "answerable": to_bool(row["answerable"]),
        "reference_answer": text(row["reference_answer"]),
        "tags": tags,
        "split": text(row["split"]).lower(),
        "source": text(row["source"]).lower(),
        "spans": [],
    }
    where = row["line"]
    if not question["id"] or not question["question"]:
        errors.append(f"{where}: id and question are required.")
    if question["answerable"] is None:
        errors.append(f"{where}: answerable must be TRUE or FALSE.")
    for tag in tags:
        if tag not in TAGS:
            errors.append(f"{where}: unknown tag '{tag}'. Use {', '.join(TAGS)}.")
    if question["split"] not in SPLITS:
        errors.append(f"{where}: split must be dev or test.")
    if question["source"] not in SOURCES:
        errors.append(f"{where}: source must be human, claude or gpt.")
    return question


def to_span(row: dict, errors: list[str]) -> dict:
    span = {
        "question_id": text(row["question_id"]),
        "document": text(row["document"]),
        "page": None,
        "quote": text(row["quote"]),
        "grade": to_whole_number(row["grade"]),
        "line": row["line"],
    }
    try:
        span["page"] = to_page(row["page"])
    except ValueError:
        errors.append(f"{row['line']}: page must be a number.")
    if not span["quote"]:
        errors.append(f"{row['line']}: quote is required.")
    if span["grade"] not in GRADES:
        errors.append(f"{row['line']}: grade must be 1 or 2.")
    return span


def attach_spans(questions: list[dict], spans: list[dict], corpus_documents: set[str], errors: list[str]) -> None:
    questions_by_id = {question["id"]: question for question in questions}
    for span in spans:
        question = questions_by_id.get(span["question_id"])
        if question is None:
            errors.append(f"{span['line']}: no question has id '{span['question_id']}'.")
            continue
        if span["document"] not in corpus_documents:
            errors.append(f"{span['line']}: '{span['document']}' is not in the corpus folder.")
        question_span = {key: value for key, value in span.items() if key not in ("question_id", "line")}
        question["spans"].append(question_span)


def check_unique_ids(questions: list[dict], errors: list[str]) -> None:
    counts = Counter(question["id"] for question in questions)
    for question_id, count in counts.items():
        if count > 1:
            errors.append(f"Question id '{question_id}' is used {count} times.")


def check_question(question: dict, errors: list[str]) -> None:
    where = question["id"]
    is_unanswerable_tag = "unanswerable" in question["tags"]
    essential_spans = [span for span in question["spans"] if span["grade"] == ESSENTIAL_GRADE]

    if question["answerable"] is False and question["tags"] != ["unanswerable"]:
        errors.append(f"{where}: an unanswerable row has the single tag 'unanswerable'.")
    if question["answerable"] is True and is_unanswerable_tag:
        errors.append(f"{where}: an answerable row can't be tagged 'unanswerable'.")
    if question["answerable"] is False and question["spans"]:
        errors.append(f"{where}: an unanswerable row has no spans.")
    if question["answerable"] is True and not essential_spans:
        errors.append(f"{where}: an answerable row needs at least one span graded 2.")
    if "multi-hop" in question["tags"] and len(essential_spans) < 2:
        errors.append(f"{where}: a multi-hop row needs at least two spans graded 2.")


def check_author(question: dict, errors: list[str]) -> None:
    needs_human = question["split"] == "test" or any(tag in HUMAN_ONLY_TAGS for tag in question["tags"])
    if needs_human and question["source"] != "human":
        errors.append(f"{question['id']}: test, unanswerable and multi-hop rows must be written by a human.")


def text(value) -> str:
    if value is None:
        return ""
    return str(value).strip()


def to_bool(value) -> bool | None:
    if isinstance(value, bool):
        return value
    lowered = text(value).lower()
    if lowered in ("true", "yes", "1"):
        return True
    if lowered in ("false", "no", "0"):
        return False
    return None


def to_page(value) -> int | None:
    if value is None or text(value) == "":
        return None
    return int(float(value))


def to_whole_number(value):
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value
