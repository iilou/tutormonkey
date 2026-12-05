import numpy as np

RESAMPLES = 10_000
SEED = 0
CONFIDENCE = 0.95
DECIMALS = 4


def bootstrap_ci(values: list[float], resamples: int = RESAMPLES, seed: int = SEED) -> dict[str, float]:
    if not values:
        raise ValueError("A confidence interval needs at least one value.")

    data = np.asarray(values, dtype=float)
    generator = np.random.default_rng(seed)
    picks = generator.integers(0, len(data), size=(resamples, len(data)))
    resampled_means = data[picks].mean(axis=1)

    tail_percent = (1 - CONFIDENCE) / 2 * 100
    low, high = np.percentile(resampled_means, [tail_percent, 100 - tail_percent])
    return {
        "mean": round(float(data.mean()), DECIMALS),
        "low": round(float(low), DECIMALS),
        "high": round(float(high), DECIMALS),
    }


def paired_difference(after: dict[str, float], before: dict[str, float]) -> dict[str, float] | None:
    shared_ids = sorted(set(after) & set(before))
    if not shared_ids:
        return None
    differences = [after[question_id] - before[question_id] for question_id in shared_ids]
    return {"questions": len(shared_ids), **bootstrap_ci(differences)}
