import json
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from functools import wraps
from pathlib import Path
from uuid import UUID, uuid4

from app.core.config import settings

write_lock = threading.Lock()


@dataclass
class QueryTrace:
    user_id: UUID
    conversation_id: UUID | None
    question: str
    query_id: str = field(default_factory=lambda: uuid4().hex)
    started_at: str = field(default_factory=lambda: datetime.now(UTC).isoformat())
    rewritten_query: str | None = None
    stages: list[dict] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    open_details: list[dict] = field(default_factory=list, repr=False)

    @contextmanager
    def stage(self, name: str) -> Iterator[dict]:
        details: dict = {}
        self.open_details.append(details)
        started = time.perf_counter()
        try:
            yield details
        except Exception as error:
            details["error"] = str(error)
            raise
        finally:
            self.open_details.pop()
            latency_ms = round((time.perf_counter() - started) * 1000)
            self.stages.append({"stage": name, "latency_ms": latency_ms, **details})

    def current_details(self) -> dict:
        if self.open_details:
            return self.open_details[-1]
        return {}

    def write(self) -> None:
        event = asdict(self)
        event.pop("open_details")
        log_event(event)


def traced(stage_name: str) -> Callable:
    def decorate(function: Callable) -> Callable:
        @wraps(function)
        def run(trace: QueryTrace, *args, **kwargs):
            with trace.stage(stage_name) as details:
                result = function(trace, *args, **kwargs)
                chunks = describe_chunks(result)
                if chunks is not None:
                    details["chunks"] = chunks
                return result

        return run

    return decorate


def describe_chunks(result) -> list[dict] | None:
    if not isinstance(result, list):
        return None
    if not all(hasattr(item, "chunk_id") for item in result):
        return None
    return [{"chunk_id": str(item.chunk_id), "score": round(item.score, 4)} for item in result]


def log_event(event: dict) -> None:
    try:
        if not settings.query_log_path:
            return
        path = Path(settings.query_log_path)
        line = json.dumps(event, default=str, ensure_ascii=False)
        with write_lock:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a", encoding="utf-8") as file:
                file.write(line + "\n")
    except Exception:
        pass


def describe_evidence(evidence: list, sources: list, citations: list[dict]) -> dict:
    try:
        return map_evidence_to_chunks(evidence, sources, citations)
    except Exception:
        return {}


def map_evidence_to_chunks(evidence: list, sources: list, citations: list[dict]) -> dict:
    prompt_passages = evidence[: len(sources)]
    dropped_passages = evidence[len(sources) :]
    chunk_by_source = {}
    for source, passage in zip(sources, prompt_passages, strict=True):
        chunk_by_source[source.source_id] = str(passage.chunk_id)
    cited_chunk_ids = [chunk_by_source[citation["source_id"]] for citation in citations]
    return {
        "prompt_chunk_ids": [str(passage.chunk_id) for passage in prompt_passages],
        "dropped_chunk_ids": [str(passage.chunk_id) for passage in dropped_passages],
        "cited_chunk_ids": cited_chunk_ids,
    }
