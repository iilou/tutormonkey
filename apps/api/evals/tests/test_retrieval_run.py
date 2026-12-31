from decimal import Decimal

import pytest

from app.core.models import AiUsage
from app.features.indexing.parsers import rapidocr
from evals.retrieval import run
from evals.retrieval.results import STRATEGIES
from evals.shared import asking
from evals.tests.conftest import CELLS, DECK, LUNA, QWEN, SCAN, read_rows, sent
from tests.fakes import FakeChatProvider, FakeOcrEngine, FakeReranker, understands
from tests.pdfs import picture_pdf


class DownAfter(FakeReranker):
    def __init__(self, calls: int) -> None:
        super().__init__()
        self.calls_left = calls

    def rerank(self, query, documents):
        self.fail = self.calls_left <= 0
        self.calls_left -= 1
        return super().rerank(query, documents)


def test_every_strategy_is_scored_on_the_answerable_questions(run_retrieval, capsys):
    run_retrieval()

    latest = run_retrieval.latest()
    assert set(latest.results) == {"cells", "scan", "follow-up", "two-pages", "nothing", "half"}
    assert all(set(result.searches) == set(STRATEGIES) for result in latest.results.values())
    output = capsys.readouterr().out
    rows = read_rows(output)
    for label in ("Dense", "Hybrid (BM25 + dense)", "Dense + rerank", "Hybrid + rerank (shipped)"):
        assert rows[label][0] == "2/4 (50%)"
    assert rows["Scanned"] == ["0/1 (0%)", "0.00", "0.00", "0.00"]
    assert rows["Memory, 1 turn ago"][0] == "1/1 (100%)"
    assert "nothing: searched" in output
    assert "MB peak memory" in output


def test_a_question_is_rewritten_once_and_every_strategy_gets_that_query(run_retrieval):
    run_retrieval("--questions", "follow-up")

    assert len(run_retrieval.rewriter.requests) == 1
    assert set(run_retrieval.embedder.queries) == {"fermentation lactate"}
    assert len(run_retrieval.embedder.queries) == 4
    assert len(run_retrieval.reranker.calls) == 2
    assert run_retrieval.answerer.requests == []
    understood = sent(run_retrieval.rewriter, 0)
    assert understood["message"] == "And what is the second one?"
    assert understood["current_page"] == 1
    assert understood["recent_conversation"] == [{"question": "Name two sugars", "answer": "Sucrose and lactose."}]
    passages = run_retrieval.latest().results["follow-up"].searches["hybrid_rerank"].passages
    assert {passage.document for passage in passages} == {CELLS, DECK}


def test_the_time_cost_and_tokens_of_each_search_are_saved(run_retrieval, capsys):
    run_retrieval.reranker = FakeReranker(usd_per_million_tokens=Decimal(1))

    run_retrieval("--questions", "cells")

    result = run_retrieval.latest().results["cells"]
    keyword, shipped = result.searches["bm25"], result.searches["hybrid_rerank"]
    assert keyword.seconds >= 0
    assert (keyword.usage.cost_usd, keyword.usage.input_tokens) == (0, 0)
    assert shipped.usage.cost_usd == Decimal(shipped.usage.input_tokens - 5) / 1_000_000
    assert (result.rewrite.usage.input_tokens, result.rewrite.usage.output_tokens) == (100, 20)
    assert result.cost_usd == result.rewrite.usage.cost_usd + 2 * shipped.usage.cost_usd
    output = capsys.readouterr().out
    assert "Search time, p50 / p95" in output
    assert "100 tokens in and 20 out on average" in output


def test_questions_on_a_failed_document_are_misses_without_a_model_call(run_retrieval, capsys):
    run_retrieval("--questions", "scan")

    assert run_retrieval.rewriter.requests == run_retrieval.embedder.queries == []
    assert f"scan: {SCAN} isn't indexed: No text could be found" in capsys.readouterr().out


def test_a_question_read_as_a_quiz_request_is_a_miss(run_retrieval, capsys):
    run_retrieval.rewriter = understands("x", wants_quiz=True)

    run_retrieval("--questions", "cells")

    assert "request for a quiz" in run_retrieval.latest().results["cells"].problem
    assert run_retrieval.embedder.queries == []
    assert read_rows(capsys.readouterr().out)["Dense"][0] == "0/1 (0%)"


def test_a_hosted_database_or_storage_is_refused(run_retrieval, test_settings, monkeypatch):
    for name, url in (
        ("database_url", "postgresql://user:secret@ep-cool.neon.tech/neondb"),
        ("database_url", "postgresql://localhost/neondb?host=ep-cool.neon.tech"),
        ("r2_endpoint_url", "https://account.r2.cloudflarestorage.com"),
        ("r2_endpoint_url", None),
    ):
        with monkeypatch.context() as patch:
            patch.setattr(test_settings, name, url)
            with pytest.raises(SystemExit, match="only runs on this machine") as stopped:
                run_retrieval()
            assert "secret" not in str(stopped.value)

    assert run_retrieval.files() == []


def test_a_local_model_makes_the_whole_run_local(run_retrieval, test_settings, monkeypatch):
    for name in ("openai_api_key", "voyage_api_key", "openrouter_api_key"):
        monkeypatch.setattr(test_settings, name, None)
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", 0)

    run_retrieval("--questions", "cells", model=QWEN)

    assert (test_settings.embedding_provider, test_settings.rerank_provider) == ("ollama", "ollama")
    assert "cells" in run_retrieval.latest().results


def test_a_paid_run_uses_the_hosted_search_models(run_retrieval, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "embedding_provider", "ollama")

    run_retrieval("--questions", "scan")

    assert (test_settings.embedding_provider, test_settings.rerank_provider) == ("voyage", "voyage")


def test_a_missing_key_stops_a_paid_run_before_any_call(run_retrieval, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "voyage_api_key", None)

    with pytest.raises(SystemExit, match="VOYAGE_API_KEY"):
        run_retrieval()

    assert run_retrieval.files() == []


def test_a_run_stops_at_the_cap_and_reports_what_it_has(run_retrieval, monkeypatch, capsys):
    monkeypatch.setattr(asking, "MAX_USD", Decimal("0.00001"))

    run_retrieval("--questions", "cells", "follow-up", "nothing")

    assert list(run_retrieval.latest().results) == ["cells"]
    output = capsys.readouterr().out
    assert "cap with 2 questions left." in output
    assert "1 of 3 questions" in output


def test_todays_spending_limit_stops_a_paid_run(run_retrieval, session, create_user):
    user_id, _ = create_user()
    session.add(AiUsage(user_id=user_id, kind="chat", model=LUNA, input_tokens=1, output_tokens=1, cost=Decimal("1")))
    session.commit()

    with pytest.raises(SystemExit, match="GLOBAL_DAILY_LIMIT_USD"):
        run_retrieval()

    assert run_retrieval.rewriter.requests == []


@pytest.mark.parametrize("broken", ["understanding", "search"])
def test_an_outage_is_tried_three_times_and_then_stops_the_run(run_retrieval, broken):
    if broken == "understanding":
        run_retrieval.rewriter = FakeChatProvider([], fail_with="Down.")
    else:
        run_retrieval.reranker = FakeReranker(fail=True)

    with pytest.raises(SystemExit, match=r"cells failed 3 times: .*[Dd]own"):
        run_retrieval("--questions", "cells")

    assert run_retrieval.latest().results == {}


def test_a_stopped_run_can_be_finished(run_retrieval):
    run_retrieval.reranker = DownAfter(calls=2)
    with pytest.raises(SystemExit, match="--resume") as stopped:
        run_retrieval("--questions", "cells", "follow-up")
    [path] = run_retrieval.files()
    assert str(path) in str(stopped.value)
    assert list(run_retrieval.latest().results) == ["cells"]

    run_retrieval.reranker = FakeReranker()
    run_retrieval("--resume", str(path))

    assert run_retrieval.files() == [path]
    assert list(run_retrieval.latest().results) == ["cells", "follow-up"]
    assert len(run_retrieval.reranker.calls) == 2


def test_a_run_is_only_resumed_with_the_same_model(run_retrieval):
    run_retrieval("--questions", "cells")

    with pytest.raises(SystemExit, match="Resume it with the same ones"):
        run_retrieval("--resume", str(run_retrieval.files()[0]), model=QWEN)


def test_a_run_is_only_resumed_with_the_same_parser(run_retrieval, monkeypatch):
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine([]))
    run_retrieval("--questions", "cells")

    with pytest.raises(SystemExit, match="Resume it with the same ones"):
        run_retrieval("--resume", str(run_retrieval.files()[0]), "--parser", "rapidocr")


def test_the_chosen_parser_reads_the_scans(run_retrieval, documents_folder, monkeypatch, capsys):
    (documents_folder / SCAN).write_bytes(picture_pdf())
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine(["A codon is three bases."]))

    run_retrieval("--parser", "rapidocr", "--questions", "scan", "cells")

    latest = run_retrieval.latest()
    assert latest.info.parser == "rapidocr"
    assert [document.file_name for document in latest.info.documents if document.error] == []
    assert read_rows(capsys.readouterr().out)["Scanned"][0] == "1/1 (100%)"


def test_a_comparison_lists_the_questions_that_changed(run_retrieval, monkeypatch, capsys):
    run_retrieval.rewriter = understands("x", wants_quiz=True)
    run_retrieval("--questions", "cells", "nothing")
    [earlier] = run_retrieval.files()
    capsys.readouterr()

    run_retrieval.rewriter = understands("fermentation lactate")
    monkeypatch.setattr(run, "RESULTS_DIRECTORY", run_retrieval.directory / "later")
    run_retrieval("--questions", "cells", "scan", "--compare", str(earlier))

    compared = capsys.readouterr().out.split("Compared with")[1]
    assert "on 1 shared questions" in compared
    assert read_rows(compared)["Dense"][0] == "0/1 (0%) → 1/1 (100%)"
    assert "wrong to right (1):\n- cells: What does fermentation make?" in compared
    assert "right to wrong" not in compared


def test_a_file_that_is_not_a_run_is_refused(run_retrieval, tmp_path):
    other = tmp_path / "other.jsonl"
    other.write_text("{}", encoding="utf-8")

    with pytest.raises(SystemExit, match="isn't a results file from evals.retrieval"):
        run_retrieval("--compare", str(other))


def test_unknown_questions_are_refused(run_retrieval):
    with pytest.raises(SystemExit, match="No such questions: nope"):
        run_retrieval("--questions", "nope")


@pytest.mark.parametrize(("model", "image_model"), [(LUNA, "gpt-6-luna"), (QWEN, None)])
def test_only_a_paid_run_describes_figures(run_retrieval, model, image_model):
    run_retrieval("--questions", "cells", model=model)

    assert run_retrieval.latest().info.image_model == image_model
