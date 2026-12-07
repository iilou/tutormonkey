import json
from decimal import Decimal

import pytest
from langfuse import Langfuse
from pydantic import SecretStr

from app.core.models import Chunk
from app.features.chat import rerank, search
from evals.generation import answer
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
    judges = {"current": FakeJudge()}
    monkeypatch.setattr(generation, "get_judge", lambda: judges["current"])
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
    }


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


def sent_evidence(provider: FakeChatProvider) -> list[list[dict]]:
    return [json.loads(request.messages[-1].content)["library_evidence"] for request in provider.requests]


def test_a_run_answers_the_dev_split_with_each_generator_from_the_same_passages(generation_run, capsys):
    generation_run["run"]("--allow-free-models")

    luna = generation_run["providers"][LUNA]
    haiku = generation_run["providers"][HAIKU]
    assert len(luna.requests) == 3
    assert sent_evidence(luna) == sent_evidence(haiku)
    assert sent_evidence(luna)[0]

    latest = read_latest(generation_run)
    assert latest["split"] == "dev"
    assert latest["answered"] == 3
    assert latest["generators"][LUNA]["cited"]["mean"] == 1.0
    assert latest["generators"][HAIKU]["cited"]["mean"] == 0.0
    assert latest["paired"]["first"] == LUNA
    assert latest["paired"]["second"] == HAIKU
    assert latest["paired"]["difference"]["cited"]["mean"] == -1.0
    assert latest["paired"]["difference"]["cited"]["questions"] == 2

    answers = read_answers(generation_run)
    assert [line["id"] for line in answers] == ["q001", "q002", "q003"]
    first = answers[0]["generators"][LUNA]
    assert first["answer"] == "Orchids are zygomorphic [[S1]]."
    assert first["cited"] == ["S1"]
    assert first["sources"][0]["source_id"] == "S1"
    assert first["output_tokens"] == 20
    assert first["cost_usd"] > 0
    assert "| gpt-6-luna |" in capsys.readouterr().out


def test_cited_counts_only_sources_that_were_sent_and_skips_unanswerable_rows(generation_run):
    generation_run["use"](FakeChatProvider(["See [[S9]]."]), FakeChatProvider(["See [[S1]]."]))

    generation_run["run"]("--allow-free-models")

    values = read_latest(generation_run)["question_values"]
    assert values[LUNA]["q001"]["cited"] == 0
    assert values[HAIKU]["q001"]["cited"] == 1
    assert "cited" not in values[HAIKU]["q003"]
    assert values[HAIKU]["q003"]["cited_when_unanswerable"] == 1


def test_cut_off_follows_the_output_limit(generation_run):
    generation_run["use"](FakeChatProvider(["Long"], hit_output_limit=True), FakeChatProvider(["Short"]))

    generation_run["run"]("--allow-free-models")

    generators = read_latest(generation_run)["generators"]
    assert generators[LUNA]["cut_off"]["mean"] == 1.0
    assert generators[HAIKU]["cut_off"]["mean"] == 0.0


def test_the_spend_cap_stops_the_run_before_the_next_model_call(generation_run):
    with pytest.raises(SystemExit, match="--max-usd"):
        generation_run["run"]("--allow-free-models", "--max-usd", "0.00001")

    assert len(generation_run["providers"][LUNA].requests) == 1
    assert generation_run["providers"][HAIKU].requests == []
    assert not generation_run["results"].exists()


def test_a_provider_failure_lists_every_failed_question(generation_run):
    generation_run["use"](FakeChatProvider([], fail_with="Provider is down."), FakeChatProvider(["Fine."]))

    with pytest.raises(SystemExit) as raised:
        generation_run["run"]("--allow-free-models")

    message = str(raised.value)
    for question_id in ("q001", "q002", "q003"):
        assert f"{question_id} with {LUNA} failed: Provider is down." in message
    assert not generation_run["results"].exists()


def test_a_retrieval_fallback_stops_the_run_before_any_answer(generation_run):
    luna = FakeChatProvider(["Fine."])
    generation_run["use"](luna, FakeChatProvider(["Fine."]), reranker=FakeReranker(fail=True))

    with pytest.raises(SystemExit) as raised:
        generation_run["run"]("--allow-free-models")

    assert "q001 retrieval failed: Reranking failed" in str(raised.value)
    assert luna.requests == []


def test_limit_answers_only_the_first_rows(generation_run):
    generation_run["run"]("--allow-free-models", "--limit", "2")

    assert read_latest(generation_run)["answered"] == 2
    assert len(generation_run["providers"][LUNA].requests) == 2


def test_an_unavailable_generator_stops_the_run(generation_run, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "anthropic_api_key", None)

    with pytest.raises(SystemExit, match=HAIKU):
        generation_run["run"]("--allow-free-models")

    assert generation_run["providers"][LUNA].requests == []


def test_free_models_are_refused_by_default(generation_run):
    with pytest.raises(SystemExit, match="paid"):
        generation_run["run"]()


def test_a_traced_run_is_one_experiment_per_generator_with_check_scores(generation_run, hosted_dataset, spans):
    generation_run["run"]("--trace", "--allow-free-models")

    finished = spans()
    roots = [span for span in finished if span.name == "experiment-item-run"]
    assert len(roots) == 6
    run_names = {root.attributes["langfuse.experiment.name"] for root in roots}
    assert {name.split("_golden_test_dev_")[1] for name in run_names} == {LUNA, HAIKU}
    tasks = {span.context.span_id: span for span in finished if span.name == "experiment-item-task"}
    chats = [span for span in finished if span.name == "chat"]
    chat_roots = [tasks[chat.parent.span_id].parent.span_id for chat in chats]
    assert sorted(chat_roots) == sorted(root.context.span_id for root in roots)
    evidence = [span for span in finished if span.name == "generation-evidence"]
    assert len(evidence) == 1

    judged = [span for span in finished if span.name == "judge-faithfulness"]
    judged_roots = [tasks[span.parent.span_id].parent.span_id for span in judged]
    assert sorted(judged_roots) == sorted(root.context.span_id for root in roots)

    scores = generation_run["scores"]
    checks = {"cited", "cut_off", "cited_when_unanswerable"}
    criteria = {"refusal_correctness", "faithfulness", "citation_correctness", "answer_correctness"}
    assert {score["name"] for score in scores} == checks | criteria
    assert len(scores) == 32
    assert {score["data_type"] for score in scores} == {"BOOLEAN"}
    faithfulness = next(score for score in scores if score["name"] == "faithfulness")
    assert faithfulness["comment"] == "Checked faithfulness."
    assert faithfulness["metadata"]["judge_model"] == "fake-judge"

    trace_ids = {format(root.context.trace_id, "032x") for root in roots}
    answers = read_answers(generation_run)
    assert {line["generators"][LUNA]["trace_id"] for line in answers} <= trace_ids


def test_each_answer_is_judged_and_the_summary_compares_the_criteria(generation_run):
    generation_run["run"]("--allow-free-models")

    latest = read_latest(generation_run)
    assert latest["generators"][LUNA]["faithfulness"]["mean"] == 1.0
    assert "answer_correctness" in latest["paired"]["difference"]
    assert latest["judge_model"] == "fake-judge"
    assert latest["judge_spent_usd"] > 0

    answers = read_answers(generation_run)
    passages = answers[0]["passages"]
    assert passages[0]["source_id"] == "S1"
    assert passages[0]["text"]
    assert answers[0]["generators"][LUNA]["verdicts"]["faithfulness"]["verdict"] == 1

    judge = generation_run["judges"]["current"]
    first = judge.requests[0]
    assert first.passages == passages
    assert first.reference_answer == "Reference for q001."


def test_judge_errors_are_counted_apart_from_fails(generation_run):
    generation_run["use_judge"](FakeJudge(fail={"faithfulness"}))

    generation_run["run"]("--allow-free-models")

    latest = read_latest(generation_run)
    assert "faithfulness" not in latest["question_values"][LUNA]["q001"]
    assert latest["judge_errors"][LUNA]["faithfulness"] == 3


def test_no_judge_skips_judging(generation_run):
    generation_run["run"]("--allow-free-models", "--no-judge")

    assert generation_run["judges"]["current"].requests == []
    latest = read_latest(generation_run)
    assert latest["judge_model"] is None
    assert "verdicts" not in read_answers(generation_run)[0]["generators"][LUNA]


def test_a_missing_judge_key_stops_the_run_before_any_model_call(generation_run, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openrouter_api_key", None)

    with pytest.raises(SystemExit, match="OPENROUTER_API_KEY"):
        generation_run["run"]("--allow-free-models")

    assert generation_run["providers"][LUNA].requests == []


def test_judge_spend_counts_toward_the_cap(generation_run):
    generation_run["use_judge"](FakeJudge(cost=Decimal("1")))

    with pytest.raises(SystemExit, match="--max-usd"):
        generation_run["run"]("--allow-free-models", "--max-usd", "1.5")

    assert len(generation_run["providers"][LUNA].requests) == 1
    assert generation_run["providers"][HAIKU].requests == []
