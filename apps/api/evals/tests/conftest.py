import json
from pathlib import Path

import pytest
from langfuse import Langfuse
from pydantic import SecretStr

from app.core.search.retrieval import RetrievalModels
from app.features.chat.ai import ChatAi
from evals.generation import run as generation
from evals.generation.results import read_generation_run
from evals.retrieval import rescore
from evals.retrieval import run as retrieval
from evals.retrieval.results import read_retrieval_run
from evals.shared import attempts, library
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
    make_question("half", "partly_covered", CELLS, "What makes lactate, and who found it?", [LACTATE]),
]


def sent(provider: FakeChatProvider, call: int) -> dict:
    return json.loads(provider.requests[call].messages[-1].content)


def read_rows(output: str) -> dict[str, list[str]]:
    lines = [line for line in output.splitlines() if line.startswith("| ")]
    rows = {}
    for line in lines:
        label, *cells = (cell.strip() for cell in line[1:-1].split("|"))
        rows.setdefault(label, cells)
    return rows


class RetrievalRunner:
    def __init__(self, monkeypatch, directory: Path) -> None:
        self.monkeypatch = monkeypatch
        self.directory = directory
        self.embedder = FakeEmbedder()
        self.reranker = FakeReranker()
        self.answerer = FakeChatProvider(["Lactate [[S1]]."])
        self.rewriter = understands("fermentation lactate")

    def __call__(self, *arguments: str, model: str = LUNA) -> None:
        router = FakePromptRouter(self.answerer, self.rewriter)
        models = RetrievalModels(embedder=self.embedder, reranker=self.reranker)
        ai = ChatAi(provider_for=lambda model: router, retrieval=models)
        self.monkeypatch.setattr(retrieval, "get_chat_ai", lambda: ai)
        retrieval.main([model, *arguments])

    def files(self) -> list[Path]:
        return sorted(self.directory.glob("*.jsonl"))

    def latest(self):
        return read_retrieval_run(self.files()[-1])


class GenerationRunner:
    def __init__(self, monkeypatch, directory: Path, search: RetrievalRunner) -> None:
        self.monkeypatch = monkeypatch
        self.directory = directory
        self.search = search
        self.provider = FakeChatProvider(["Lactate [[S1]]."])
        self.judge = FakeJudge()

    def __call__(self, *arguments: str, model: str = LUNA, searched: tuple[str, ...] = ()) -> None:
        if not self.search.files():
            self.search(*(("--questions", *searched) if searched else ()))
        self.monkeypatch.setattr(generation, "get_chat_provider", lambda model: self.provider)
        self.monkeypatch.setattr(generation, "get_judge", lambda is_local: self.judge)
        generation.main([model, str(self.search.files()[-1]), *arguments])

    def files(self) -> list[Path]:
        return sorted(self.directory.glob("*.jsonl"))

    def latest(self):
        return read_generation_run(self.files()[-1])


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
def scores(monkeypatch) -> list[dict]:
    sent = []
    monkeypatch.setattr(Langfuse, "create_score", lambda client, **score: sent.append(score))
    monkeypatch.setattr(Langfuse, "_get_project_id", lambda client: "test-project")
    return sent


@pytest.fixture
def local_langfuse(run_retrieval, test_settings, monkeypatch) -> None:
    monkeypatch.setattr(test_settings, "tracing_enabled", True)
    monkeypatch.setattr(test_settings, "langfuse_public_key", "pk-lf-test")
    monkeypatch.setattr(test_settings, "langfuse_secret_key", SecretStr("sk-lf-test"))
    monkeypatch.setattr(test_settings, "langfuse_base_url", "http://localhost:3100")


@pytest.fixture
def run_retrieval(
    session, fake_storage, documents_folder, tmp_path, monkeypatch, test_settings, scores
) -> RetrievalRunner:
    questions_file = tmp_path / "questions_test.jsonl"
    questions_file.write_text("\n".join(json.dumps(question) for question in QUESTIONS), encoding="utf-8")
    for module in (retrieval, rescore, generation):
        monkeypatch.setattr(module, "QUESTIONS_FILE", questions_file)
    monkeypatch.setattr(retrieval, "RESULTS_DIRECTORY", tmp_path / "retrieval")
    monkeypatch.setattr(attempts, "RETRY_PAUSE_SECONDS", 0)
    monkeypatch.setattr(test_settings, "r2_endpoint_url", "http://127.0.0.1:8333")
    monkeypatch.setattr(test_settings, "tracing_enabled", False)
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", 1)
    for name in ("openai_api_key", "voyage_api_key", "openrouter_api_key"):
        monkeypatch.setattr(test_settings, name, SecretStr("key"))
    return RetrievalRunner(monkeypatch, tmp_path / "retrieval")


@pytest.fixture
def run_generation(run_retrieval, tmp_path, monkeypatch) -> GenerationRunner:
    monkeypatch.setattr(generation, "RESULTS_DIRECTORY", tmp_path / "generation")
    return GenerationRunner(monkeypatch, tmp_path / "generation", run_retrieval)
