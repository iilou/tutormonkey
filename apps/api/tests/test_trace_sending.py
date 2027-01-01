import asyncio
from threading import Event

import pytest
from fastapi import FastAPI
from fastapi.responses import StreamingResponse

from app.core import tracing


class FakeTraces:
    def __init__(self, steps: list[str], flush=None) -> None:
        self.steps = steps
        self.on_flush = flush

    def flush(self) -> None:
        self.steps.append("traces")
        if self.on_flush:
            self.on_flush()


def make_app(max_seconds: float = 10) -> FastAPI:
    app = FastAPI()
    app.add_middleware(tracing.SendTracesBeforeResponseEnds, max_seconds=max_seconds)

    @app.post("/json")
    def answer() -> dict:
        return {}

    @app.get("/json")
    def read() -> dict:
        return {}

    @app.post("/stream")
    def stream() -> StreamingResponse:
        return StreamingResponse(iter(["one", "two"]))

    return app


def call(app: FastAPI, method: str, path: str, steps: list[str]) -> None:
    async def receive() -> dict:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict) -> None:
        if message["type"] == "http.response.body":
            steps.append("part" if message.get("more_body") else "end")

    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": [],
        "http_version": "1.1",
        "asgi": {"version": "3.0", "spec_version": "2.4"},
    }
    asyncio.run(app(scope, receive, send))


@pytest.mark.parametrize(
    ("method", "path", "expected"),
    [
        ("POST", "/json", ["traces", "end"]),
        ("POST", "/stream", ["part", "part", "traces", "end"]),
        ("GET", "/json", ["end"]),
    ],
)
def test_traces_are_sent_before_a_response_ends(monkeypatch, method, path, expected):
    steps = []
    monkeypatch.setattr(tracing, "start_tracing", lambda: FakeTraces(steps))

    call(make_app(), method, path, steps)

    assert steps == expected


def test_a_failed_flush_does_not_break_the_response(monkeypatch):
    steps = []
    monkeypatch.setattr(tracing, "start_tracing", lambda: FakeTraces(steps, flush=lambda: 1 / 0))

    call(make_app(), "POST", "/json", steps)

    assert steps == ["traces", "end"]


def test_a_slow_flush_is_left_behind(monkeypatch):
    steps = []
    release = Event()

    def wait_for_release() -> None:
        release.wait(10)
        steps.append("late")

    monkeypatch.setattr(tracing, "start_tracing", lambda: FakeTraces(steps, flush=wait_for_release))

    async def run() -> None:
        await tracing.send_traces(max_seconds=0.01)
        steps.append("moved on")
        release.set()

    asyncio.run(run())

    assert steps == ["traces", "moved on", "late"]
