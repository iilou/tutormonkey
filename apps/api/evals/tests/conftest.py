import json
from pathlib import Path

import pytest
from langfuse import Langfuse
from pydantic import SecretStr

from app.core.search.retrieval import RetrievalModels
from app.features.chat.ai import ChatAi
from evals.chat import answering, library, rescore, run
from evals.chat.results import read_run
from tests.decks import make_deck
from tests.fakes import (
    FakeChatProvider,
    FakeEmbedder,
    FakeJudge,
    FakePromptRouter,
    FakeReranker,
    understands,
)
from tests.pdfs import make_pdf, text_stream

LUNA = "gpt-6-luna"
QWEN = "qwen3:4b"
CELLS = "04-how-cells-obtain-energy.pdf"
SCAN = "09-molecular-biology.pdf"
DECK = "02-chemistry-of-life.pptx"
FILES = {
    CELLS: make_pdf([text_stream("Glycolysis splits glucose."), text_stream("Fermentation makes lactate.")]),
    SCAN: make_pdf([b""]),
    DECK: make_deck([("Water is polar.", None), ("Lactose is a disaccharide.", None)]),
}


def quote(document: str, page: int, text: str) -> dict:
    return {"document": document, "page": page, "quote": text}


def make_question(question_id: str, category: str, document: str, question: str, facts: list, **changes) -> dict:
    return {
        "id": question_id,
        "category": category,
        "opened": {"document": document, "page": 1},
        "question": question,
        "history": [],
        "turns_back": None,
        "facts": [[evidence] for evidence in facts],
        "supporting": [],
        "reference_answer": f"Reference for {question_id}.",
        **changes,
    }


LACTATE = quote(CELLS, 2, "Fermentation makes lactate.")
CODON = quote(SCAN, 1, "A codon is three bases.")
QUESTIONS = [
    make_question("cells", "simple", CELLS, "What does fermentation make?", [LACTATE]),
    make_question("scan", "simple", SCAN, "What is a codon?", [CODON]),
    make_question(
        "follow-up",
        "memory",
        DECK,
        "And what is the second one?",
        [quote(DECK, 2, "Lactose is a disaccharide.")],
        history=[{"question": "Name two sugars", "answer": "Sucrose and lactose."}],
        turns_back=1,
    ),
    make_question("two-pages", "multi_hop", CELLS, "Compare them", [LACTATE, CODON]),
    make_question("nothing", "no_answer", DECK, "Who discovered water?", []),
]


class EvalRunner:
    def __init__(self, monkeypatch, tmp_path: Path) -> None:
        self.monkeypatch = monkeypatch
        self.directory = tmp_path / "results"
        self.embedder = FakeEmbedder()
        self.reranker = FakeReranker()
        self.judge = FakeJudge()
        self.provider = FakeChatProvider(["Lactate [[S1]]."])
        self.rewriter = understands("fermentation lactate")

    def __call__(self, *arguments: str, model: str = LUNA) -> None:
        router = FakePromptRouter(self.provider, self.rewriter)
        retrieval = RetrievalModels(embedder=self.embedder, reranker=self.reranker)
        ai = ChatAi(provider_for=lambda model: router, retrieval=retrieval)
        self.monkeypatch.setattr(run, "get_chat_ai", lambda: ai)
        self.monkeypatch.setattr(run, "get_judge", lambda is_local: self.judge)
        run.main([model, *arguments])

    def files(self) -> list[Path]:
        return sorted(self.directory.glob("*.jsonl"))

    def latest(self):
        return read_run(self.files()[-1])


@pytest.fixture
def documents_folder(tmp_path, monkeypatch) -> Path:
    folder = tmp_path / "documents"
    folder.mkdir()
    for name, data in FILES.items():
        (folder / name).write_bytes(data)
    monkeypatch.setattr(library, "OUTPUT_DIRECTORY", folder)
    monkeypatch.setattr(library, "FILE_NAMES", sorted(FILES))
    return folder


@pytest.fixture
def run_eval(session, fake_storage, documents_folder, tmp_path, monkeypatch, test_settings) -> EvalRunner:
    questions_file = tmp_path / "questions_test.jsonl"
    questions_file.write_text("\n".join(json.dumps(question) for question in QUESTIONS), encoding="utf-8")
    monkeypatch.setattr(run, "QUESTIONS_FILE", questions_file)
    monkeypatch.setattr(rescore, "QUESTIONS_FILE", questions_file)
    monkeypatch.setattr(run, "RESULTS_DIRECTORY", tmp_path / "results")
    monkeypatch.setattr(answering, "RETRY_PAUSE_SECONDS", 0)
    monkeypatch.setattr(test_settings, "r2_endpoint_url", "http://127.0.0.1:8333")
    monkeypatch.setattr(Langfuse, "score_current_trace", lambda client, **score: None)
    monkeypatch.setattr(test_settings, "tracing_enabled", False)
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", 1)
    for name in ("openai_api_key", "voyage_api_key", "openrouter_api_key"):
        monkeypatch.setattr(test_settings, name, SecretStr("key"))
    return EvalRunner(monkeypatch, tmp_path)
