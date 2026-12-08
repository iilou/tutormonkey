import json
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from evals.common.experiment import EvalError
from evals.common.report import result_name

PROGRESS_SUFFIX = "_progress.jsonl"
NOT_A_PROGRESS_FILE = "{name} isn't a progress file from evals.generation."
WRONG_RUN = "{name} is from a run on {golden_file} ({split} split). Resume it with the same --golden and --split."
RESUME_HINT = "Progress saved to {path}. Re-run with --resume {path} to answer only the questions left."


@dataclass
class Progress:
    path: Path
    run_at: datetime
    golden_file: str
    split: str
    done: dict[str, dict[str, dict]] = field(default_factory=dict)


def start_progress(results_directory: Path, run_at: datetime, golden_file: str, split: str) -> Progress:
    name = result_name(run_at, golden_file, split, kind="generation") + PROGRESS_SUFFIX
    return Progress(
        path=results_directory / name,
        run_at=run_at,
        golden_file=golden_file,
        split=split,
    )


def resume_progress(path: Path, golden_file: str, split: str) -> Progress:
    if not path.name.endswith(PROGRESS_SUFFIX) or not path.exists():
        raise EvalError(NOT_A_PROGRESS_FILE.format(name=path.name))
    lines = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not lines:
        raise EvalError(NOT_A_PROGRESS_FILE.format(name=path.name))

    first = lines[0]
    is_same_run = first["golden_file"] == golden_file and first["split"] == split
    if not is_same_run:
        raise EvalError(WRONG_RUN.format(name=path.name, golden_file=first["golden_file"], split=first["split"]))

    progress = Progress(
        path=path,
        run_at=datetime.fromisoformat(first["run_at"]),
        golden_file=golden_file,
        split=split,
    )
    for line in lines:
        progress.done.setdefault(line["generator"], {})[line["id"]] = line["result"]
    return progress


def save_answer(progress: Progress, generator: str, question_id: str, result: dict) -> None:
    line = {
        "run_at": progress.run_at.isoformat(timespec="seconds"),
        "golden_file": progress.golden_file,
        "split": progress.split,
        "generator": generator,
        "id": question_id,
        "result": result,
    }
    progress.path.parent.mkdir(parents=True, exist_ok=True)
    with progress.path.open("a", encoding="utf-8") as file:
        file.write(json.dumps(line, ensure_ascii=False) + "\n")
    progress.done.setdefault(generator, {})[question_id] = result


def resume_hint(progress: Progress) -> str:
    if not progress.path.exists():
        return ""
    return "\n" + RESUME_HINT.format(path=progress.path)
