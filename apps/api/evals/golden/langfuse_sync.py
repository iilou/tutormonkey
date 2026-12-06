import argparse
import sys
from pathlib import Path

from langfuse import Langfuse
from langfuse.api import DatasetItem, DatasetStatus, NotFoundError

from app.core import tracing
from app.core.config import settings
from evals.golden.build import DEFAULT_OUTPUT, read_golden

MISSING_KEYS_ERROR = "Set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY to copy the golden set to Langfuse."
DATASET_DESCRIPTION = (
    "Copy of apps/api/evals/data/golden/{golden_file}, made by `python -m evals.golden.langfuse_sync` "
    "or `python -m evals.retrieval --trace`. Git is the source of truth: edits made here are overwritten."
)
EVIDENCE_FIELDS = ("document", "page", "quote", "grade")


class DatasetError(Exception):
    pass


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Copy the golden set to a Langfuse dataset.")
    parser.add_argument("--golden", type=Path, default=DEFAULT_OUTPUT)
    options = parser.parse_args(arguments)

    settings.tracing_enabled = True
    langfuse = tracing.start_tracing()
    rows = read_golden(options.golden)
    try:
        copy_golden_set(langfuse, options.golden.name, rows)
    except DatasetError as error:
        sys.exit(str(error))
    print(f"The Langfuse dataset {dataset_name(options.golden.name)} now matches {len(rows)} questions.")


def copy_golden_set(langfuse: Langfuse, golden_file: str, rows: list[dict]) -> dict[str, DatasetItem]:
    if not tracing.should_trace():
        raise DatasetError(MISSING_KEYS_ERROR)
    try:
        return sync_dataset(langfuse, golden_file, rows)
    except Exception as error:
        raise DatasetError(f"Couldn't copy {golden_file} to Langfuse: {error}") from error


def sync_dataset(langfuse: Langfuse, golden_file: str, rows: list[dict]) -> dict[str, DatasetItem]:
    name = dataset_name(golden_file)
    stale = read_dataset(langfuse, name, golden_file)
    current = {}
    for row in rows:
        item = dataset_item(name, row)
        found = stale.pop(item["id"], None)
        if found is not None and is_same_item(found, item):
            current[item["id"]] = found
        else:
            current[item["id"]] = langfuse.create_dataset_item(dataset_name=name, status=DatasetStatus.ACTIVE, **item)

    for item in stale.values():
        if item.status != DatasetStatus.ARCHIVED:
            archive(langfuse, item)
    return current


def dataset_name(golden_file: str) -> str:
    return Path(golden_file).stem


def dataset_item(name: str, row: dict) -> dict:
    evidence = [{field: span[field] for field in EVIDENCE_FIELDS} for span in row["spans"]]
    return {
        "id": f"{name}-{row['id']}",
        "input": {"question": row["question"]},
        "expected_output": {
            "answerable": row["answerable"],
            "reference_answer": row["reference_answer"],
            "evidence": evidence,
        },
        "metadata": {
            "question_id": row["id"],
            "tags": row["tags"],
            "split": row["split"],
            "source": row["source"],
        },
    }


def read_dataset(langfuse: Langfuse, name: str, golden_file: str) -> dict[str, DatasetItem]:
    try:
        dataset = langfuse.get_dataset(name)
    except NotFoundError:
        langfuse.create_dataset(name=name, description=DATASET_DESCRIPTION.format(golden_file=golden_file))
        return {}
    return {item.id: item for item in dataset.items}


def is_same_item(found: DatasetItem, item: dict) -> bool:
    is_active = found.status == DatasetStatus.ACTIVE
    has_same_content = (
        found.input == item["input"]
        and found.expected_output == item["expected_output"]
        and found.metadata == item["metadata"]
    )
    return is_active and has_same_content


def archive(langfuse: Langfuse, item: DatasetItem) -> None:
    langfuse.create_dataset_item(
        dataset_name=item.dataset_name,
        id=item.id,
        input=item.input,
        expected_output=item.expected_output,
        metadata=item.metadata,
        status=DatasetStatus.ARCHIVED,
    )


if __name__ == "__main__":
    main()
