import argparse
import json
import sys
from collections.abc import Callable
from pathlib import Path
from random import Random

from langfuse import Langfuse
from langfuse.api import AnnotationQueueObjectType

from app.core import tracing
from app.core.config import settings

PAGE_SIZE = 100
MISSING_KEYS_ERROR = "Set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY to fill an annotation queue."
MISSING_QUEUE_ERROR = "There is no annotation queue named {name}. Create it in Langfuse first."
MISSING_TRACE_WARNING = "{question_id} {generator} has no trace id. Re-run evals.generation with --trace."


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Add the traces of a generation run to an annotation queue.")
    parser.add_argument("--answers", type=Path, required=True)
    parser.add_argument("--queue", required=True)
    parser.add_argument("--unanswerable", type=int, default=5)
    parser.add_argument("--questions", type=int)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--dry-run", action="store_true")
    options = parser.parse_args(arguments)

    rows = read_answers(options.answers)
    questions = choose_questions(rows, options.unanswerable, Random(options.seed))
    if options.questions is not None:
        questions = questions[: options.questions]
    traces = list_traces(questions)

    if options.dry_run:
        print_traces(traces)
        return

    settings.tracing_enabled = True
    langfuse = tracing.start_tracing()
    if not tracing.should_trace():
        sys.exit(MISSING_KEYS_ERROR)
    queue_id = find_queue(langfuse, options.queue)
    queued = queued_trace_ids(langfuse, queue_id)
    added = add_traces(langfuse, queue_id, traces, queued)
    print(f"Added {added} traces to {options.queue}. {len(traces) - added} were already there.")


def read_answers(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as file:
        return [json.loads(line) for line in file if line.strip()]


def choose_questions(rows: list[dict], unanswerable_count: int, random: Random) -> list[tuple[str, dict]]:
    incorrect = [row for row in rows if has_failed_verdict(row)]
    others = [row for row in rows if not has_failed_verdict(row)]
    unanswerable = [row for row in others if not row["answerable"]]
    sample_size = min(unanswerable_count, len(unanswerable))
    forced_unanswerable = random.sample(unanswerable, sample_size)
    rest = [row for row in others if row not in forced_unanswerable]
    random.shuffle(rest)
    labelled_incorrect = [("incorrect", row) for row in incorrect]
    labelled_unanswerable = [("unanswerable", row) for row in forced_unanswerable]
    labelled_rest = [("random", row) for row in rest]
    return labelled_incorrect + labelled_unanswerable + labelled_rest


def has_failed_verdict(row: dict) -> bool:
    for result in row["generators"].values():
        verdicts = result.get("verdicts") or {}
        for verdict in verdicts.values():
            is_failed = verdict["verdict"] == 0
            if is_failed:
                return True
    return False


def list_traces(questions: list[tuple[str, dict]]) -> list[dict]:
    traces = []
    for reason, row in questions:
        for generator, result in sorted(row["generators"].items()):
            trace_id = result.get("trace_id")
            if trace_id is None:
                print(MISSING_TRACE_WARNING.format(question_id=row["id"], generator=generator))
                continue
            trace = {
                "question_id": row["id"],
                "generator": generator,
                "trace_id": trace_id,
                "reason": reason,
            }
            traces.append(trace)
    return traces


def print_traces(traces: list[dict]) -> None:
    for trace in traces:
        print(f"{trace['question_id']}  {trace['generator']:<20} {trace['reason']:<13} {trace['trace_id']}")
    print(f"{len(traces)} traces would be added.")


def find_queue(langfuse: Langfuse, name: str) -> str:
    queues = read_all_pages(lambda page: langfuse.api.annotation_queues.list_queues(page=page, limit=PAGE_SIZE))
    for queue in queues:
        if queue.name == name:
            return queue.id
    sys.exit(MISSING_QUEUE_ERROR.format(name=name))


def queued_trace_ids(langfuse: Langfuse, queue_id: str) -> set[str]:
    items = read_all_pages(
        lambda page: langfuse.api.annotation_queues.list_queue_items(
            queue_id,
            page=page,
            limit=PAGE_SIZE,
        )
    )
    return {item.object_id for item in items if item.object_type == AnnotationQueueObjectType.TRACE}


def read_all_pages(read_page: Callable) -> list:
    items = []
    page = 1
    while True:
        response = read_page(page)
        items.extend(response.data)
        is_last_page = page >= response.meta.total_pages
        if is_last_page:
            return items
        page += 1


def add_traces(langfuse: Langfuse, queue_id: str, traces: list[dict], queued: set[str]) -> int:
    added = 0
    for trace in traces:
        if trace["trace_id"] in queued:
            continue
        langfuse.api.annotation_queues.create_queue_item(
            queue_id,
            object_id=trace["trace_id"],
            object_type=AnnotationQueueObjectType.TRACE,
        )
        added += 1
    return added
