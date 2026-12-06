import pytest

from evals.retrieval.gate import BASELINE_FILE, LATEST_FILE, RESULTS_DIRECTORY, check_gate, read_json


def test_retrieval_gate():
    latest = read_json(RESULTS_DIRECTORY / LATEST_FILE)
    if latest is None:
        pytest.skip("No retrieval run yet. Run python -m evals.retrieval first.")
    baseline = read_json(RESULTS_DIRECTORY / BASELINE_FILE)

    failures = check_gate(latest, baseline)

    assert not failures, "\n".join(failures)
