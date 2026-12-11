import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path
from random import Random

from langfuse import Langfuse

from app.core import tracing
from app.core.config import settings
from evals.generation.judging import CRITERIA

HUMAN_PREFIX = "human-"
PAGE_SIZE = 100
RESAMPLES = 5_000
CONFIDENCE = 0.95
MISSING_KEYS_ERROR = "Set LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY to read human labels from Langfuse."
NO_PAIRS_ERROR = "No human label in Langfuse matches a judge verdict in {name}. Label its traces first."


def main(arguments: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Compare human labels in Langfuse with the judge's verdicts.")
    parser.add_argument("--answers", type=Path, required=True)
    parser.add_argument("--seed", type=int, default=0)
    options = parser.parse_args(arguments)

    answers = read_answers(options.answers)
    settings.tracing_enabled = True
    langfuse = tracing.start_tracing()
    if not tracing.should_trace():
        sys.exit(MISSING_KEYS_ERROR)

    labels = read_human_labels(langfuse)
    pairs = pair_labels(answers, labels)
    if not pairs:
        sys.exit(NO_PAIRS_ERROR.format(name=options.answers.name))
    print_report(pairs, Random(options.seed))


def read_answers(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as file:
        return [json.loads(line) for line in file if line.strip()]


def read_human_labels(langfuse: Langfuse) -> list[dict]:
    labels = []
    cursor = None
    while True:
        response = langfuse.api.scores.get_many(
            source="ANNOTATION",
            fields="subject",
            limit=PAGE_SIZE,
            cursor=cursor,
        )
        labels.extend(describe_label(score) for score in response.data)
        cursor = response.meta.cursor
        if cursor is None:
            return labels


def describe_label(score) -> dict:
    return {
        "subject_kind": score.subject.kind,
        "trace_id": score.subject.id,
        "criterion": score.name.removeprefix(HUMAN_PREFIX),
        "value": bool(score.value),
        "timestamp": score.timestamp,
    }


def pair_labels(answers: list[dict], labels: list[dict]) -> list[dict]:
    verdicts = judge_verdicts(answers)
    latest = latest_labels(labels)
    pairs = []
    for key, human in sorted(latest.items()):
        judge = verdicts.get(key)
        if judge is None:
            continue
        pair = {**judge, "human": human}
        pairs.append(pair)
    return pairs


def judge_verdicts(answers: list[dict]) -> dict[tuple[str, str], dict]:
    verdicts = {}
    for row in answers:
        for generator, result in row["generators"].items():
            trace_id = result.get("trace_id")
            for criterion, verdict in (result.get("verdicts") or {}).items():
                is_scored = verdict["verdict"] in (0, 1)
                if trace_id is None or not is_scored:
                    continue
                verdicts[(trace_id, criterion)] = {
                    "trace_id": trace_id,
                    "question_id": row["id"],
                    "generator": generator,
                    "criterion": criterion,
                    "judge": verdict["verdict"] == 1,
                }
    return verdicts


def latest_labels(labels: list[dict]) -> dict[tuple[str, str], bool]:
    newest = {}
    for label in labels:
        is_trace_label = label["subject_kind"] == "trace"
        if not is_trace_label:
            continue
        key = (label["trace_id"], label["criterion"])
        is_newer = key not in newest or label["timestamp"] > newest[key]["timestamp"]
        if is_newer:
            newest[key] = label
    return {key: label["value"] for key, label in newest.items()}


def cohen_kappa(pairs: list[dict]) -> float | None:
    count = len(pairs)
    observed = sum(pair["human"] == pair["judge"] for pair in pairs) / count
    human_pass = sum(pair["human"] for pair in pairs) / count
    judge_pass = sum(pair["judge"] for pair in pairs) / count
    expected = human_pass * judge_pass + (1 - human_pass) * (1 - judge_pass)
    if expected == 1:
        return None
    return (observed - expected) / (1 - expected)


def kappa_interval(pairs: list[dict], random: Random) -> tuple[float, float] | None:
    pairs_by_trace = defaultdict(list)
    for pair in pairs:
        pairs_by_trace[pair["trace_id"]].append(pair)
    traces = list(pairs_by_trace)
    kappas = []
    for _ in range(RESAMPLES):
        picked = random.choices(traces, k=len(traces))
        resampled = [pair for trace_id in picked for pair in pairs_by_trace[trace_id]]
        kappa = cohen_kappa(resampled)
        if kappa is not None:
            kappas.append(kappa)
    if not kappas:
        return None
    kappas.sort()
    tail = (1 - CONFIDENCE) / 2
    return kappas[int(tail * len(kappas))], kappas[int((1 - tail) * len(kappas)) - 1]


def print_report(pairs: list[dict], random: Random) -> None:
    print("| criterion | n | agreement | kappa |")
    print("| --- | --- | --- | --- |")
    for criterion in CRITERIA:
        chosen = [pair for pair in pairs if pair["criterion"] == criterion]
        if chosen:
            print(f"| {criterion} | {len(chosen)} | {agreement(chosen):.3f} | {format_kappa(cohen_kappa(chosen))} |")
    pooled = format_kappa(cohen_kappa(pairs))
    interval = kappa_interval(pairs, random)
    if interval is not None:
        pooled += f" [{interval[0]:.3f}, {interval[1]:.3f}]"
    traces = len({pair["trace_id"] for pair in pairs})
    print(f"| **pooled** ({traces} traces) | {len(pairs)} | {agreement(pairs):.3f} | {pooled} |")
    print_disagreements(pairs)


def agreement(pairs: list[dict]) -> float:
    return sum(pair["human"] == pair["judge"] for pair in pairs) / len(pairs)


def format_kappa(kappa: float | None) -> str:
    if kappa is None:
        return "n/a"
    return f"{kappa:.3f}"


def print_disagreements(pairs: list[dict]) -> None:
    disagreements = [pair for pair in pairs if pair["human"] != pair["judge"]]
    disagreements.sort(key=lambda pair: (pair["question_id"], pair["generator"], pair["criterion"]))
    print(f"\n{len(disagreements)} disagreements:")
    for pair in disagreements:
        human = "pass" if pair["human"] else "fail"
        judge = "pass" if pair["judge"] else "fail"
        print(f"  {pair['question_id']} {pair['generator']:<18} {pair['criterion']:<22} human {human}, judge {judge}")
