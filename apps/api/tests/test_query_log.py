import json
from pathlib import Path
from uuid import uuid4

import pytest

from app.core.schemas import Citation
from app.features.chat.query_log import QueryTrace, describe_evidence, log_event, traced
from app.features.chat.schemas import LibraryPassage


def make_trace() -> QueryTrace:
    return QueryTrace(user_id=uuid4(), conversation_id=uuid4(), question="What is it?")


def make_passage(score: float) -> LibraryPassage:
    return LibraryPassage(
        chunk_id=uuid4(),
        score=score,
        document_id=uuid4(),
        title="notes.txt",
        location={"kind": "text", "start": 0, "end": 4},
        text="text",
    )


def read_log(test_settings) -> list[dict]:
    lines = Path(test_settings.query_log_path).read_text(encoding="utf-8").splitlines()
    return [json.loads(line) for line in lines]


def test_stage_records_latency_and_details():
    trace = make_trace()

    with trace.stage("rewrite") as details:
        details["model"] = "qwen3:4b"

    assert trace.stages[0]["stage"] == "rewrite"
    assert trace.stages[0]["model"] == "qwen3:4b"
    assert isinstance(trace.stages[0]["latency_ms"], int)


def test_stage_records_errors_and_reraises():
    trace = make_trace()

    with pytest.raises(ValueError), trace.stage("dense"):
        raise ValueError("database went away")

    assert trace.stages[0]["error"] == "database went away"


def test_traced_records_chunk_ids_and_scores_in_rank_order():
    trace = make_trace()
    passages = [make_passage(0.9), make_passage(0.5)]

    @traced("dense")
    def search(trace: QueryTrace) -> list[LibraryPassage]:
        return passages

    search(trace)

    chunks = trace.stages[0]["chunks"]
    assert chunks == [
        {"chunk_id": str(passages[0].chunk_id), "score": 0.9},
        {"chunk_id": str(passages[1].chunk_id), "score": 0.5},
    ]


def test_write_appends_one_json_line_per_query(test_settings):
    first = make_trace()
    second = make_trace()

    first.write()
    second.write()

    records = read_log(test_settings)
    assert [record["query_id"] for record in records] == [first.query_id, second.query_id]
    assert "open_details" not in records[0]


def test_logging_failure_is_silent(test_settings, tmp_path, monkeypatch):
    monkeypatch.setattr(test_settings, "query_log_path", str(tmp_path))

    log_event({"query_id": "abc"})


def test_describe_evidence_splits_prompt_dropped_and_cited():
    evidence = [make_passage(0.9), make_passage(0.8)]
    source = Citation(
        source_id="S1",
        document_id=evidence[0].document_id,
        title="notes.txt",
        location=evidence[0].location,
    )

    described = describe_evidence(evidence, [source], [{"source_id": "S1"}])

    assert described["prompt_chunk_ids"] == [str(evidence[0].chunk_id)]
    assert described["dropped_chunk_ids"] == [str(evidence[1].chunk_id)]
    assert described["cited_chunk_ids"] == [str(evidence[0].chunk_id)]
