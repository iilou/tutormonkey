import json
from decimal import Decimal

import pytest
from langfuse import Langfuse
from pydantic import SecretStr

from app.core.models import Chunk
from app.features.chat import rerank, search
from evals.generation import answer, judging
from evals.generation import run as generation
from tests.fakes import FakeChatProvider, FakeEmbedder, FakeJudge, FakeReranker, vector_pointing_at

ORCHID = "Zygomorphic orchid flowers are bilaterally symmetric."
CELL = "The mitochondria is the powerhouse of the cell."
LUNA = "gpt-6-luna"
HAIKU = "claude-haiku-5-5"


@pytest.fixture
def generation_run(session, create_user, upload_document, tmp_path, monkeypatch, test_settings):
    monkeypatch.setattr(test_settings, "tracing_enabled", False)
    monkeypatch.setattr(test_settings, "openai_api_key", SecretStr("sk-test"))
    monkeypatch.setattr(test_settings, "anthropic_api_key", SecretStr("sk-ant-test"))
    monkeypatch.setattr(test_settings, "chat_daily_limit_usd", Decimal(1))
    monkeypatch.setattr(test_settings, "rerank_daily_limit_usd", Decimal(1))
    monkeypatch.setattr(test_settings, "openrouter_api_key", SecretStr("sk-or-test"))
    monkeypatch.setattr(answer, "RETRY_PAUSE_SECONDS", 0)
    judges = {"current": FakeJudge()}
    monkeypatch.setattr(judging, "get_judge", lambda: judges["current"])
    scores = []
    monkeypatch.setattr(Langfuse, "create_score", lambda client, **score: scores.append(score))
    monkeypatch.setattr(Langfuse, "_get_project_id", lambda client: "project-test")
    user_id, headers = create_user()
    document = upload_document(headers, title="biology.txt", content=b"Biology.")
    for index, (text, position) in enumerate([(ORCHID, 5), (CELL, 3)]):
        session.add(
            Chunk(
                document_id=document["id"],
                chunk_index=index,
                text=text,
                embedding=vector_pointing_at(position),
                embedding_model=FakeEmbedder.model_name,
                location={"kind": "text", "start": 0, "end": len(text)},
            )
        )
    session.commit()

    golden = tmp_path / "golden_test.jsonl"
    rows = [
        golden_row("q001", "zygomorphic"),
        golden_row("q002", "powerhouse cell"),
        golden_row("q003", "who found orchids?", answerable=False),
        golden_row("q004", "mitochondria", split="test"),
    ]
    golden.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")
    corpus = make_corpus(tmp_path, ["biology.txt"])

    providers = {}

    def use(luna: FakeChatProvider, haiku: FakeChatProvider, reranker: FakeReranker | None = None) -> None:
        providers[LUNA] = luna
        providers[HAIKU] = haiku
        chosen_reranker = reranker or FakeReranker()
        monkeypatch.setattr(answer, "get_chat_provider", lambda model: providers[model.id])
        monkeypatch.setattr(search, "get_embedder", lambda: FakeEmbedder(query_position=3))
        monkeypatch.setattr(rerank, "get_reranker", lambda: chosen_reranker)
        monkeypatch.setattr(generation, "get_embedder", lambda: FakeEmbedder())
        monkeypatch.setattr(generation, "get_reranker", lambda: chosen_reranker)

    def run(*extra: str) -> None:
        generation.main(
            [
                "--user",
                str(user_id),
                "--golden",
                str(golden),
                "--corpus",
                str(corpus),
                "--results",
                str(tmp_path / "results"),
                *extra,
            ]
        )

    def use_judge(judge: FakeJudge) -> None:
        judges["current"] = judge

    use(FakeChatProvider(["Orchids are zygomorphic [[S1]]."]), FakeChatProvider(["Orchids are symmetric."]))
    return {
        "run": run,
        "use": use,
        "use_judge": use_judge,
        "judges": judges,
        "results": tmp_path / "results",
        "providers": providers,
        "scores": scores,
        "headers": headers,
    }


def make_corpus(tmp_path, names: list[str]):
    corpus = tmp_path / "corpus"
    corpus.mkdir(exist_ok=True)
    for name in names:
        (corpus / name).write_bytes(b"")
    return corpus


def golden_row(question_id: str, question: str, answerable: bool = True, split: str = "dev") -> dict:
    return {
        "id": question_id,
        "question": question,
        "answerable": answerable,
        "reference_answer": f"Reference for {question_id}.",
        "tags": ["explanation"],
        "split": split,
        "source": "claude",
        "spans": [],
    }


def read_latest(generation_run) -> dict:
    return json.loads((generation_run["results"] / "generation_latest.json").read_text(encoding="utf-8"))


def read_answers(generation_run) -> list[dict]:
    [path] = generation_run["results"].glob("generation_*_golden_test_dev_answers.jsonl")
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
