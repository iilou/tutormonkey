import argparse
import json
import sys
from pathlib import Path

from evals.golden.quotes import MATCH_THRESHOLD, load_corpus, match_spans
from evals.golden.sheet import GoldenError, read_sheet

DATA_DIRECTORY = Path(__file__).resolve().parents[1] / "data"
DEFAULT_CORPUS = DATA_DIRECTORY / "corpus" / "v2"
DEFAULT_OUTPUT = DATA_DIRECTORY / "golden" / "golden_v2.jsonl"


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Turn the golden-set workbook into a JSONL file.")
    parser.add_argument("--sheet", type=Path, required=True)
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--allow-agent-rows",
        action="store_true",
        help="Accept agent-written test, unanswerable and multi-hop rows (golden v2 is written entirely by agents).",
    )
    options = parser.parse_args(arguments)

    try:
        rows = import_golden(options.sheet, options.corpus, options.out, options.allow_agent_rows)
    except GoldenError as error:
        sys.exit(str(error))
    print(f"Wrote {len(rows)} questions to {options.out}")


def import_golden(sheet: Path, corpus: Path, output: Path, allow_agent_rows: bool = False) -> list[dict]:
    pages_by_document = load_corpus(corpus)
    rows = read_sheet(sheet, set(pages_by_document), allow_agent_rows)

    misses = match_spans(rows, pages_by_document)
    if misses:
        listing = "\n".join(misses)
        raise GoldenError(f"These quotes match no page text at {MATCH_THRESHOLD}% or more:\n{listing}")

    write_golden(output, rows)
    return rows


def write_golden(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = [json.dumps(row, ensure_ascii=False) + "\n" for row in rows]
    path.write_text("".join(lines), encoding="utf-8")


def read_golden(path: Path) -> list[dict]:
    lines = path.read_text(encoding="utf-8").splitlines()
    return [json.loads(line) for line in lines if line.strip()]


if __name__ == "__main__":
    main()
