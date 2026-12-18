import json
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from evals.generation.experiment import EvalError
from evals.generation.report import result_name

PROGRESS_SUFFIX = "_progress.jsonl"
NOT_A_PROGRESS_FILE = "{name} isn't a progress file from evals.generation."
WRONG_RUN = (
    "{name} is from a run of {generator} on {golden_file} ({split} split). Resume it with the same model and --split."
)
RESUME_HINT = "Progress saved to {path}. Re-run with --resume {path} to answer only the questions left."


@dataclass
class Progress:
    path: Path
    run_at: datetime
    golden_file: str
    split: str
    generator: str
    done: dict[str, dict] = field(default_factory=dict)


def start_progress(
    results_directory: Path,
    run_at: datetime,
    golden_file: str,
    split: str,
    generator: str,
) -> Progress:
    name = result_name(run_at, golden_file, split) + PROGRESS_SUFFIX
    return Progress(
        path=results_directory / name,
        run_at=run_at,
        golden_file=golden_file,
        split=split,
        generator=generator,
    )


def resume_progress(path: Path, golden_file: str, split: str, generator: str) -> Progress:
    if not path.name.endswith(PROGRESS_SUFFIX) or not path.exists():
        raise EvalError(NOT_A_PROGRESS_FILE.format(name=path.name))
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not lines:
        raise EvalError(NOT_A_PROGRESS_FILE.format(name=path.name))

    first = lines[0]
    is_same_run = first["golden_file"] == golden_file and first["split"] == split and first["generator"] == generator
    if not is_same_run:
        raise EvalError(WRONG_RUN.format(name=path.name, **first))

    progress = Progress(
        path=path,
        run_at=datetime.fromisoformat(first["run_at"]),
        golden_file=golden_file,
        split=split,
        generator=generator,
    )
    for line in lines:
        progress.done[line["id"]] = line["result"]
    return progress


def save_answer(progress: Progress, question_id: str, result: dict) -> None:
    line = {
        "run_at": progress.run_at.isoformat(timespec="seconds"),
        "golden_file": progress.golden_file,
        "split": progress.split,
        "generator": progress.generator,
        "id": question_id,
        "result": result,
    }
    progress.path.parent.mkdir(parents=True, exist_ok=True)
    with progress.path.open("a", encoding="utf-8") as file:
        file.write(json.dumps(line, ensure_ascii=False) + "\n")
    progress.done[question_id] = result


def resume_hint(progress: Progress) -> str:
    if not progress.path.exists():
        return ""
    return "\n" + RESUME_HINT.format(path=progress.path)
