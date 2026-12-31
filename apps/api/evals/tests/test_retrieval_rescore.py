import json
from pathlib import Path

import pytest
from sqlalchemy import delete, select

from app.core.models import Chunk
from app.features.indexing.parsers import rapidocr
from evals.retrieval import rescore
from evals.tests.conftest import CELLS, SCAN, make_question, read_rows
from tests.fakes import FakeOcrEngine
from tests.pdfs import picture_pdf


def change_labels(facts: list[dict]) -> None:
    question = make_question("cells", "simple", CELLS, "What does fermentation make?", facts)
    rescore.QUESTIONS_FILE.write_text(json.dumps(question), encoding="utf-8")


@pytest.fixture
def saved(run_retrieval, capsys) -> Path:
    run_retrieval("--questions", "cells", "scan")
    capsys.readouterr()
    [path] = run_retrieval.files()
    return path


def test_a_saved_run_is_scored_with_todays_labels_without_a_model_call(run_retrieval, saved, capsys):
    calls = (len(run_retrieval.rewriter.requests), len(run_retrieval.embedder.queries))
    before = saved.read_text(encoding="utf-8")

    rescore.main([str(saved)])
    assert read_rows(capsys.readouterr().out)["All"][0] == "1/2 (50%)"

    change_labels([{"document": CELLS, "page": 1, "quote": "Mitochondria are where respiration happens."}])
    rescore.main([str(saved), "--compare", str(saved)])
    output = capsys.readouterr().out

    assert read_rows(output.split("Compared with")[0])["All"][0] == "0/1 (0%)"
    assert f"- cells: “Mitochondria are where respiration happens.” on {CELLS}, page 1" in output
    assert (len(run_retrieval.rewriter.requests), len(run_retrieval.embedder.queries)) == calls
    assert saved.read_text(encoding="utf-8") == before


def test_unreadable_evidence_is_not_checked_once_the_chunks_changed(session, saved, capsys):
    chunk = session.scalars(select(Chunk).where(Chunk.text.contains("lactate"))).first()
    session.execute(delete(Chunk).where(Chunk.id == chunk.id))
    session.commit()

    rescore.main([str(saved)])

    assert "Unreadable evidence: not checked" in capsys.readouterr().out


def test_a_garbled_scan_is_a_miss_listed_as_unreadable(run_retrieval, documents_folder, monkeypatch, capsys):
    (documents_folder / SCAN).write_bytes(picture_pdf())
    monkeypatch.setattr(rapidocr, "load_engine", lambda: FakeOcrEngine(["A c0d0n iz thr33 b4ses."]))

    run_retrieval("--parser", "rapidocr", "--questions", "scan", "cells")

    output = capsys.readouterr().out
    assert read_rows(output)["Scanned"][0] == "0/1 (0%)"
    assert f"- scan: “A codon is three bases.” on {SCAN}, page 1" in output
    assert "- cells:" not in output


def test_a_hosted_database_is_refused(saved, test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "database_url", "postgresql://user:secret@ep-cool.neon.tech/neondb")

    with pytest.raises(SystemExit, match="only runs on this machine"):
        rescore.main([str(saved)])


def test_a_file_that_is_not_a_run_is_refused(run_retrieval, tmp_path):
    other = tmp_path / "other.jsonl"
    other.write_text("{}", encoding="utf-8")

    with pytest.raises(SystemExit, match="isn't a results file"):
        rescore.main([str(other)])
