import json
from pathlib import Path

FLOOR = 0.70
MAX_DROP = 0.05
GATE_STRATEGY = "hybrid_rerank"
GATE_METRIC = "hit@5"
RESULTS_DIRECTORY = Path(__file__).resolve().parents[1] / "data" / "results" / "retrieval"
LATEST_FILE = "retrieval_latest.json"
BASELINE_FILE = "baseline_retrieval.json"


def check_gate(latest: dict, baseline: dict | None) -> list[str]:
    current = gate_value(latest)
    if current is None:
        return [f"The latest run has no {GATE_STRATEGY} result."]

    failures = []
    if current < FLOOR:
        failures.append(f"{GATE_STRATEGY} {GATE_METRIC} is {current:.3f}, below the {FLOOR:.2f} floor.")
    if baseline is None:
        return failures

    latest_set = describe_set(latest)
    baseline_set = describe_set(baseline)
    if latest_set != baseline_set:
        failures.append(
            f"The baseline was run on {baseline_set} and this run on {latest_set}. "
            "Refresh the baseline with --save-baseline."
        )
        return failures

    previous = gate_value(baseline)
    if previous is None:
        return failures
    drop = round(previous - current, 4)
    if drop > MAX_DROP:
        failures.append(
            f"{GATE_STRATEGY} {GATE_METRIC} dropped {drop:.3f} from the baseline's {previous:.3f} "
            f"(the most allowed is {MAX_DROP:.2f})."
        )
    return failures


def gate_value(summary: dict) -> float | None:
    strategy = summary["strategies"].get(GATE_STRATEGY)
    if strategy is None:
        return None
    return strategy[GATE_METRIC]["mean"]


def describe_set(summary: dict) -> str:
    return f"{summary['golden_file']} ({summary['split']})"


def read_json(path: Path) -> dict | None:
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))
