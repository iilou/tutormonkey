import json
from random import Random
from types import SimpleNamespace

from langfuse.api import AnnotationQueueObjectType

from evals.annotate import run as annotate
from evals.tests.conftest import HAIKU, LUNA


def answer_row(question_id: str, answerable: bool = True, failed_by: str | None = None) -> dict:
    generators = {}
    for generator in [LUNA, HAIKU]:
        verdict = 1
        if generator == failed_by:
            verdict = 0
        generators[generator] = {
            "trace_id": f"{question_id}-{generator}",
            "verdicts": {"answer_correctness": {"verdict": verdict}},
        }
    return {"id": question_id, "answerable": answerable, "generators": generators}


def make_rows() -> list[dict]:
    rows = [answer_row(f"q{index:03}") for index in range(1, 11)]
    rows += [answer_row(f"u{index:03}", answerable=False) for index in range(1, 8)]
    rows.append(answer_row("q004x", failed_by=HAIKU))
    rows.append(answer_row("u008", answerable=False, failed_by=LUNA))
    return rows


def question_ids(questions: list[tuple[str, dict]]) -> list[str]:
    return [row["id"] for _, row in questions]


def test_incorrect_questions_come_first_then_five_unanswerable():
    questions = annotate.choose_questions(make_rows(), 5, Random(0))

    ids = question_ids(questions)
    reasons = [reason for reason, _ in questions]
    assert ids[:2] == ["q004x", "u008"]
    assert all(question_id.startswith("u") for question_id in ids[2:7])
    assert reasons == ["incorrect"] * 2 + ["unanswerable"] * 5 + ["random"] * 12
    assert len(set(ids)) == len(ids) == 19


def test_rest_is_shuffled_by_seed():
    first = question_ids(annotate.choose_questions(make_rows(), 5, Random(1)))
    again = question_ids(annotate.choose_questions(make_rows(), 5, Random(1)))
    other = question_ids(annotate.choose_questions(make_rows(), 5, Random(2)))

    assert first == again
    assert first != other


def test_asks_for_more_unanswerable_than_exist():
    rows = [answer_row("q001"), answer_row("u001", answerable=False)]

    questions = annotate.choose_questions(rows, 5, Random(0))

    assert question_ids(questions) == ["u001", "q001"]


def test_both_generators_of_a_question_stay_together():
    questions = annotate.choose_questions(make_rows(), 5, Random(0))[:3]

    traces = annotate.list_traces(questions)

    assert len(traces) == 6
    for index in range(0, 6, 2):
        assert traces[index]["question_id"] == traces[index + 1]["question_id"]
        assert {traces[index]["generator"], traces[index + 1]["generator"]} == {LUNA, HAIKU}


def test_skips_answers_without_a_trace_id(capsys):
    row = answer_row("q001")
    row["generators"][HAIKU]["trace_id"] = None

    traces = annotate.list_traces([("random", row)])

    assert [trace["generator"] for trace in traces] == [LUNA]
    assert "q001 claude-haiku-5-5 has no trace id" in capsys.readouterr().out


class FakeQueues:
    def __init__(self, queued: list[str]):
        self.created = []
        self.items = [
            SimpleNamespace(object_id=trace_id, object_type=AnnotationQueueObjectType.TRACE) for trace_id in queued
        ]

    def list_queues(self, page: int, limit: int):
        queues = [SimpleNamespace(id="queue-1", name="Error Analysis")]
        return SimpleNamespace(data=queues, meta=SimpleNamespace(total_pages=1))

    def list_queue_items(self, queue_id: str, page: int, limit: int):
        page_items = self.items[(page - 1) * limit : page * limit]
        total_pages = max(1, -(-len(self.items) // limit))
        return SimpleNamespace(data=page_items, meta=SimpleNamespace(total_pages=total_pages))

    def create_queue_item(self, queue_id: str, object_id: str, object_type):
        self.created.append((queue_id, object_id, object_type))


def test_adds_traces_and_skips_the_ones_already_queued(tmp_path, monkeypatch, capsys):
    rows = [answer_row("q001"), answer_row("u001", answerable=False)]
    answers = tmp_path / "answers.jsonl"
    answers.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")
    already_queued = [f"filler-{index}" for index in range(150)] + [f"q001-{LUNA}"]
    queues = FakeQueues(already_queued)
    langfuse = SimpleNamespace(api=SimpleNamespace(annotation_queues=queues))
    monkeypatch.setattr(annotate.tracing, "start_tracing", lambda: langfuse)
    monkeypatch.setattr(annotate.tracing, "should_trace", lambda: True)

    annotate.main(["--answers", str(answers), "--queue", "Error Analysis"])

    created_ids = [object_id for _, object_id, _ in queues.created]
    assert created_ids == [f"u001-{HAIKU}", f"u001-{LUNA}", f"q001-{HAIKU}"]
    assert all(object_type == AnnotationQueueObjectType.TRACE for _, _, object_type in queues.created)
    assert "Added 3 traces to Error Analysis. 1 were already there." in capsys.readouterr().out
