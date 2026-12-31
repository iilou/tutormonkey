import json
from pathlib import Path

import pytest
from sqlalchemy import delete, select

from app.core.models import Chunk
from app.features.indexing.parsers import rapidocr
from evals.chat import rescore
from evals.tests.conftest import CELLS, SCAN, make_question
from tests.fakes import FakeOcrEngine
from tests.pdfs import picture_pdf


def rewrite(path: Path, change_info=lambda info: None, change_result=lambda result: None) -> None:
    info, *results = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
    change_info(info)
    for result in results:
        change_result(result)
    path.write_text("\n".join(json.dumps(line) for line in (info, *results)), encoding="utf-8")


def change_labels(facts: list[dict]) -> None:
    question = make_question("cells", "simple", CELLS, "What does fermentation make?", facts)
    rescore.QUESTIONS_FILE.write_text(json.dumps(question), encoding="utf-8")


@pytest.fixture
def saved(run_eval, capsys) -> Path:
    run_eval("--questions", "cells", "scan")
    capsys.readouterr()
    [path] = run_eval.files()
    return path


def test_a_saved_run_is_scored_with_todays_labels_without_a_model_call(run_eval, saved, capsys):
    calls = (len(run_eval.provider.requests), len(run_eval.judge.requests), len(run_eval.embedder.queries))
    before = saved.read_text(encoding="utf-8")

    rescore.main([str(saved)])
    assert "| All | 1/2 (50%) |" in capsys.readouterr().out

    change_labels([{"document": CELLS, "page": 1, "quote": "Mitochondria are where respiration happens."}])
    rescore.main([str(saved)])
    output = capsys.readouterr().out

    assert "| All | 0/1 (0%) |" in output
    assert f"- cells: “Mitochondria are where respiration happens.” on {CELLS}, page 1" in output
    assert (len(run_eval.provider.requests), len(run_eval.judge.requests), len(run_eval.embedder.queries)) == calls
    assert saved.read_text(encoding="utf-8") == before


def test_a_file_from_before_figures_leaves_out_questions_that_need_one(saved, capsys):
    def drop_new_fields(result: dict) -> None:
        result["page_found"] = True
        for passage in result["passages"]:
            del passage["is_figure"]

    rewrite(saved, lambda info: (info.pop("image_model"), info.pop("figure_prompt")), drop_new_fields)
    change_labels([{"document": CELLS, "page": 2, "figure": None}])

    rescore.main([str(saved), "--compare", str(saved)])

    report, comparison = capsys.readouterr().out.split("Compared with")
    assert "| All | – | – | – | – | 1/1 (100%) |" in report
    assert "– → –" in comparison
    for text in (report, comparison):
        assert "questions that need a figure are left out" in text


def test_described_figures_are_recognised_in_files_that_do_not_mark_them(saved, capsys):
    def describe(result: dict) -> None:
        for passage in result["passages"]:
            del passage["is_figure"]
            if passage["page"] == 2:
                passage["text"] += "\nIn the picture: A muscle."

    rewrite(saved, change_result=describe)
    change_labels([{"document": CELLS, "page": 2, "figure": None}])

    rescore.main([str(saved)])

    assert "| All | 1/1 (100%) |" in capsys.readouterr().out


def test_unreadable_evidence_is_not_checked_once_the_chunks_changed(session, saved, capsys):
    chunk = session.scalars(select(Chunk).where(Chunk.text.contains("lactate"))).first()
    session.execute(delete(Chunk).where(Chunk.id == chunk.id))
    session.commit()

    rescore.main([str(saved)])

    assert "Unreadable evidence: not checked" in capsys.readouterr().out


def test_a_garbled_scan_is_a_miss_listed_as_unreadable(run_eval, documents_folder, monkeypatch, capsys):
    (documents_folder / SCAN).write_bytes(picture_pdf())
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine(["A c0d0n iz thr33 b4ses."]))

    run_eval("--parser", "rapidocr", "--questions", "scan", "cells")

    output = capsys.readouterr().out
    assert "| Scanned | 0/1 (0%) |" in output
    assert f"- scan: “A codon is three bases.” on {SCAN}, page 1" in output
    assert "- cells:" not in output


def test_a_hosted_database_is_refused(saved, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "database_url", "postgresql://user:secret@ep-cool.neon.tech/neondb")

    with pytest.raises(SystemExit, match="only runs on this machine"):
        rescore.main([str(saved)])


def test_a_file_that_is_not_a_run_is_refused(run_eval, tmp_path):
    other = tmp_path / "other.jsonl"
    other.write_text("{}", encoding="utf-8")

    with pytest.raises(SystemExit, match="isn't a results file"):
        rescore.main([str(other)])
