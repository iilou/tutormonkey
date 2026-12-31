import json
from decimal import Decimal

import pytest

from app.core.models import AiUsage
from app.features.indexing.parsers import rapidocr
from evals.chat import run
from evals.tests.conftest import CELLS, DECK, LUNA, QWEN, SCAN
from tests.fakes import FakeChatProvider, FakeJudge, FakeOcrEngine, FakeReranker, understands
from tests.pdfs import picture_pdf


class DownAfter(FakeChatProvider):
    def __init__(self, reply_parts: list[str], answered: int) -> None:
        super().__init__(reply_parts)
        self.answered = answered

    def stream(self, request):
        if len(self.requests) >= self.answered:
            self.fail_with = "Down."
        return super().stream(request)


def sent(provider: FakeChatProvider, call: int) -> dict:
    return json.loads(provider.requests[call].messages[-1].content)


def read_rows(output: str) -> dict[str, list[str]]:
    lines = [line for line in output.splitlines() if line.startswith("| ")]
    return {cells[0]: cells[1:] for line in lines if (cells := [cell.strip() for cell in line[1:-1].split("|")])}


def test_a_run_asks_every_question_and_scores_it(run_eval, capsys):
    run_eval()

    correct = {result.id: result.is_correct for result in run_eval.latest().results.values()}
    assert correct == {"cells": True, "scan": False, "follow-up": True, "two-pages": True, "nothing": True}
    output = capsys.readouterr().out
    rows = read_rows(output)
    assert (rows["All"][0], rows["All"][-1]) == ("2/4 (50%)", "3/4 (75%)")
    assert rows["Scanned"] == ["0/1 (0%)", "0.00", "0.00", "0.00", "0/1 (0%)"]
    assert (rows["Memory, 1 turn ago"][0], rows["Memory, 1 turn ago"][-1]) == ("1/1 (100%)", "1/1 (100%)")
    assert rows["No answer: said so"] == ["", "", "", "", "1/1 (100%)"]
    assert "cells: evidence found yes, correct yes" in output
    assert "MB peak memory" in output


def test_questions_on_a_failed_document_are_wrong_without_a_model_call(run_eval, capsys):
    run_eval("--questions", "scan")

    assert run_eval.provider.requests == run_eval.rewriter.requests == run_eval.judge.requests == []
    assert f"scan: {SCAN} isn't indexed: No text could be found" in capsys.readouterr().out


def test_the_app_gets_the_open_page_the_earlier_turns_and_the_whole_course(run_eval):
    run_eval("--questions", "follow-up")

    understood = sent(run_eval.rewriter, 0)
    assert understood["message"] == "And what is the second one?"
    assert understood["current_page"] == 1
    assert understood["recent_conversation"] == [{"question": "Name two sugars", "answer": "Sucrose and lactose."}]
    history = [message.content for message in run_eval.provider.requests[0].messages[:-1]]
    assert history == ["Name two sugars", "Sucrose and lactose."]
    evidence = sent(run_eval.provider, 0)["library_evidence"]
    assert {item["document"] for item in evidence} == {CELLS, DECK}
    assert run_eval.embedder.queries == ["fermentation lactate"]


def test_a_question_read_as_a_quiz_request_is_wrong(run_eval):
    run_eval.rewriter = understands("x", wants_quiz=True)

    run_eval("--questions", "cells")

    result = run_eval.latest().results["cells"]
    assert (result.passages, result.is_correct) == ([], False)
    assert run_eval.provider.requests == []


def test_a_hosted_database_or_storage_is_refused(run_eval, test_settings, monkeypatch):
    for name, url in (
        ("database_url", "postgresql://user:secret@ep-cool.neon.tech/neondb"),
        ("database_url", "postgresql://localhost/neondb?host=ep-cool.neon.tech"),
        ("r2_endpoint_url", "https://account.r2.cloudflarestorage.com"),
        ("r2_endpoint_url", None),
    ):
        with monkeypatch.context() as patch:
            patch.setattr(test_settings, name, url)
            with pytest.raises(SystemExit, match="only runs on this machine") as stopped:
                run_eval()
            assert "secret" not in str(stopped.value)

    assert run_eval.files() == []


def test_a_local_model_makes_the_whole_run_local(run_eval, test_settings, monkeypatch):
    for name in ("openai_api_key", "voyage_api_key", "openrouter_api_key"):
        monkeypatch.setattr(test_settings, name, None)
    monkeypatch.setattr(test_settings, "global_daily_limit_usd", 0)

    run_eval("--questions", "cells", model=QWEN)

    assert (test_settings.embedding_provider, test_settings.rerank_provider) == ("ollama", "ollama")
    assert run_eval.latest().results["cells"].is_correct is True


def test_a_paid_run_uses_the_hosted_search_models(run_eval, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "embedding_provider", "ollama")

    run_eval("--questions", "scan")

    assert (test_settings.embedding_provider, test_settings.rerank_provider) == ("voyage", "voyage")


def test_missing_keys_stop_a_paid_run_before_any_call(run_eval, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "openrouter_api_key", None)

    with pytest.raises(SystemExit, match="OPENROUTER_API_KEY"):
        run_eval()

    assert run_eval.files() == []


def test_a_run_stops_at_the_cap_and_reports_what_it_has(run_eval, monkeypatch, capsys):
    monkeypatch.setattr(run, "MAX_USD", Decimal("1.5"))
    run_eval.judge = FakeJudge(cost=Decimal("1"))

    run_eval("--questions", "cells", "follow-up", "nothing")

    assert list(run_eval.latest().results) == ["cells"]
    output = capsys.readouterr().out
    assert "Stopped at the $1.5 cap with 2 questions left." in output
    assert "1 of 3 questions" in output


def test_todays_spending_limit_stops_a_paid_run(run_eval, session, create_user, test_settings, monkeypatch):
    user_id, _ = create_user()
    session.add(AiUsage(user_id=user_id, kind="chat", model=LUNA, input_tokens=1, output_tokens=1, cost=Decimal("1")))
    session.commit()

    with pytest.raises(SystemExit, match="GLOBAL_DAILY_LIMIT_USD"):
        run_eval()

    assert run_eval.provider.requests == []


def test_the_cost_of_a_question_covers_the_app_and_the_judge(run_eval):
    run_eval("--questions", "cells")

    cost_of_two_chat_calls = 2 * (100 * Decimal("0.10") + 20 * Decimal("0.50")) / 1_000_000
    assert run_eval.latest().results["cells"].cost_usd == cost_of_two_chat_calls + Decimal("0.0003")


@pytest.mark.parametrize("broken", ["chat", "understanding", "search"])
def test_an_outage_is_tried_three_times_and_then_stops_the_run(run_eval, broken):
    down = FakeChatProvider([], fail_with="Down.")
    if broken == "chat":
        run_eval.provider = down
    elif broken == "understanding":
        run_eval.rewriter = down
    else:
        run_eval.reranker = FakeReranker(fail=True)

    with pytest.raises(SystemExit, match=r"cells failed 3 times: .*[Dd]own"):
        run_eval("--questions", "cells")

    assert run_eval.latest().results == {}


def test_a_short_outage_does_not_stop_the_run(run_eval):
    run_eval.provider = FakeChatProvider(["Fine [[S1]]."], fail_with="Busy.", fail_first=2)

    run_eval("--questions", "cells")

    assert run_eval.latest().results["cells"].answer == "Fine [[S1]]."


def test_a_stopped_run_can_be_finished(run_eval):
    run_eval.provider = DownAfter(["First [[S1]]."], answered=1)
    with pytest.raises(SystemExit, match="--resume") as stopped:
        run_eval("--questions", "cells", "follow-up")
    [path] = run_eval.files()
    assert str(path) in str(stopped.value)

    run_eval.provider = FakeChatProvider(["Second."])
    run_eval("--resume", str(path))

    assert run_eval.files() == [path]
    answers = {result.id: result.answer for result in run_eval.latest().results.values()}
    assert answers == {"cells": "First [[S1]].", "follow-up": "Second."}


def test_a_run_is_only_resumed_with_the_same_model(run_eval):
    run_eval("--questions", "cells")

    with pytest.raises(SystemExit, match="Resume it with the same ones"):
        run_eval("--resume", str(run_eval.files()[0]), model=QWEN)


def test_a_run_is_only_resumed_with_the_same_parser(run_eval, monkeypatch):
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine([]))
    run_eval("--questions", "cells")

    with pytest.raises(SystemExit, match="Resume it with the same ones"):
        run_eval("--resume", str(run_eval.files()[0]), "--parser", "rapidocr")


def test_the_chosen_parser_reads_the_scans(run_eval, documents_folder, monkeypatch, capsys):
    (documents_folder / SCAN).write_bytes(picture_pdf())
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine(["A codon is three bases."]))

    run_eval("--parser", "rapidocr", "--questions", "scan", "cells")

    latest = run_eval.latest()
    assert latest.info.parser == "rapidocr"
    assert [document.file_name for document in latest.info.documents if document.error] == []
    scanned = read_rows(capsys.readouterr().out)["Scanned"]
    assert (scanned[0], scanned[-1]) == ("1/1 (100%)", "1/1 (100%)")


def test_a_comparison_lists_the_questions_that_changed(run_eval, monkeypatch, capsys):
    run_eval.judge = FakeJudge(verdicts={"refusal_correctness": False})
    run_eval("--questions", "cells", "nothing")
    [earlier] = run_eval.files()
    before = earlier.read_text(encoding="utf-8")
    capsys.readouterr()

    run_eval.judge = FakeJudge(verdicts={"answer_correctness": False})
    monkeypatch.setattr(run, "RESULTS_DIRECTORY", run_eval.directory / "later")
    run_eval("--questions", "cells", "nothing", "scan", "--compare", str(earlier))

    output = capsys.readouterr().out
    assert "on 2 shared questions" in output
    compared = read_rows(output.split("Compared with")[1])["All"]
    assert (compared[0], compared[-1]) == ("1/1 (100%) → 1/1 (100%)", "1/1 (100%) → 0/1 (0%)")
    assert "Answer correct, right to wrong (1):\n- cells: What does fermentation make?" in output
    assert "Answer correct, wrong to right (1):\n- nothing: Who discovered water?" in output
    assert "Hit@5, right to wrong" not in output
    assert earlier.read_text(encoding="utf-8") == before


def test_a_file_that_is_not_a_run_is_refused(run_eval, tmp_path):
    other = tmp_path / "other.jsonl"
    other.write_text("{}", encoding="utf-8")

    with pytest.raises(SystemExit, match="isn't a results file"):
        run_eval("--compare", str(other))


def test_unknown_questions_are_refused(run_eval):
    with pytest.raises(SystemExit, match="No such questions: nope"):
        run_eval("--questions", "nope")


@pytest.mark.parametrize(("model", "image_model"), [(LUNA, "gpt-6-luna"), (QWEN, None)])
def test_only_a_paid_run_describes_figures(run_eval, model, image_model):
    run_eval("--questions", "cells", model=model)

    assert run_eval.latest().info.image_model == image_model


def test_a_retrieval_only_run_stops_after_search(run_eval, test_settings, monkeypatch, capsys):
    monkeypatch.setattr(test_settings, "openrouter_api_key", None)

    run_eval("--retrieval-only")

    assert run_eval.provider.requests == run_eval.judge.requests == []
    assert len(run_eval.rewriter.requests) == 4
    latest = run_eval.latest()
    assert latest.info.is_retrieval_only
    assert latest.results["cells"].passages
    assert latest.results["cells"].answer == ""
    output = capsys.readouterr().out
    assert read_rows(output)["All"][0] == "2/4 (50%)"
    assert "Answer correct" not in output
    assert "No answer: said so" not in output
    assert "Faithful" not in output


@pytest.mark.parametrize(("first", "second"), [([], ["--retrieval-only"]), (["--retrieval-only"], [])])
def test_a_retrieval_only_run_and_a_full_run_cannot_be_mixed(run_eval, first, second):
    run_eval("--questions", "cells", *first)

    with pytest.raises(SystemExit, match="same choice of --retrieval-only"):
        run_eval("--resume", str(run_eval.files()[0]), *second)


def test_a_comparison_with_a_retrieval_only_run_shows_search_scores_only(run_eval, monkeypatch, capsys):
    run_eval("--questions", "cells", "--retrieval-only")
    [earlier] = run_eval.files()
    monkeypatch.setattr(run, "RESULTS_DIRECTORY", run_eval.directory / "later")
    capsys.readouterr()

    run_eval("--questions", "cells", "--compare", str(earlier))

    compared = capsys.readouterr().out.split("Compared with")[1]
    assert "1/1 (100%) → 1/1 (100%)" in compared
    assert "Answer correct" not in compared
