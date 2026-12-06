import pytest
from langfuse.api import DatasetStatus
from pydantic import SecretStr

from evals.golden.langfuse_sync import DatasetError, copy_golden_set, dataset_item, sync_dataset
from tests.fakes import FakeLangfuseDatasets, hosted_item

GOLDEN_FILE = "golden_v2.jsonl"


def golden_row(question_id: str, question: str = "What is a heap?") -> dict:
    return {
        "id": question_id,
        "question": question,
        "answerable": True,
        "reference_answer": "A tree with the heap property.",
        "tags": ["explanation"],
        "split": "dev",
        "source": "claude",
        "spans": [
            {
                "document": "heaps.pdf",
                "page": 3,
                "quote": "A heap is a tree",
                "grade": 2,
                "text": "a heap is a tree",
                "match_score": 100.0,
            }
        ],
    }


def hosted(row: dict, status: DatasetStatus = DatasetStatus.ACTIVE):
    return hosted_item("golden_v2", dataset_item("golden_v2", row), status)


def test_a_dataset_item_holds_the_question_and_its_evidence():
    item = dataset_item("golden_v2", golden_row("q001"))

    assert item == {
        "id": "golden_v2-q001",
        "input": {"question": "What is a heap?"},
        "expected_output": {
            "answerable": True,
            "reference_answer": "A tree with the heap property.",
            "evidence": [{"document": "heaps.pdf", "page": 3, "quote": "A heap is a tree", "grade": 2}],
        },
        "metadata": {"question_id": "q001", "tags": ["explanation"], "split": "dev", "source": "claude"},
    }


def test_a_missing_dataset_is_created_with_every_question():
    langfuse = FakeLangfuseDatasets(exists=False)

    items = sync_dataset(langfuse, GOLDEN_FILE, [golden_row("q001"), golden_row("q002")])

    assert [dataset["name"] for dataset in langfuse.created] == ["golden_v2"]
    assert GOLDEN_FILE in langfuse.created[0]["description"]
    assert langfuse.upserts == [("golden_v2-q001", DatasetStatus.ACTIVE), ("golden_v2-q002", DatasetStatus.ACTIVE)]
    assert set(items) == {"golden_v2-q001", "golden_v2-q002"}


def test_unchanged_questions_are_not_sent_again():
    rows = [golden_row("q001"), golden_row("q002")]
    langfuse = FakeLangfuseDatasets([hosted(row) for row in rows])

    items = sync_dataset(langfuse, GOLDEN_FILE, rows)

    assert langfuse.upserts == []
    assert langfuse.created == []
    assert items == langfuse.items


def test_edited_questions_are_updated_and_removed_ones_archived():
    kept, edited, removed = golden_row("q001"), golden_row("q002"), golden_row("q003")
    langfuse = FakeLangfuseDatasets([hosted(kept), hosted(edited), hosted(removed)])
    edited_now = {**edited, "question": "What is a binary heap?"}

    items = sync_dataset(langfuse, GOLDEN_FILE, [kept, edited_now])

    assert langfuse.upserts == [("golden_v2-q002", DatasetStatus.ACTIVE), ("golden_v2-q003", DatasetStatus.ARCHIVED)]
    assert items["golden_v2-q002"].input == {"question": "What is a binary heap?"}
    assert set(items) == {"golden_v2-q001", "golden_v2-q002"}
    assert langfuse.items["golden_v2-q003"].input == {"question": "What is a heap?"}


def test_an_archived_question_back_in_the_file_is_restored():
    row = golden_row("q001")
    langfuse = FakeLangfuseDatasets([hosted(row, DatasetStatus.ARCHIVED)])

    items = sync_dataset(langfuse, GOLDEN_FILE, [row])

    assert langfuse.upserts == [("golden_v2-q001", DatasetStatus.ACTIVE)]
    assert items["golden_v2-q001"].status == DatasetStatus.ACTIVE


def test_copying_needs_langfuse_keys(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "tracing_enabled", True)
    monkeypatch.setattr(test_settings, "langfuse_public_key", None)

    with pytest.raises(DatasetError, match="LANGFUSE_PUBLIC_KEY"):
        copy_golden_set(FakeLangfuseDatasets(), GOLDEN_FILE, [golden_row("q001")])


class UnreachableLangfuse(FakeLangfuseDatasets):
    def get_dataset(self, name: str):
        raise ConnectionError("refused")


def test_a_langfuse_failure_is_reported(test_settings, monkeypatch):
    monkeypatch.setattr(test_settings, "tracing_enabled", True)
    monkeypatch.setattr(test_settings, "langfuse_public_key", "pk-lf-test")
    monkeypatch.setattr(test_settings, "langfuse_secret_key", SecretStr("sk-lf-test"))

    with pytest.raises(DatasetError, match="Couldn't copy golden_v2.jsonl to Langfuse: refused"):
        copy_golden_set(UnreachableLangfuse(), GOLDEN_FILE, [golden_row("q001")])
