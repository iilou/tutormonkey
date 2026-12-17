from collections.abc import Callable

from langfuse import Langfuse
from langfuse.api import DatasetItem

from evals.loaders.golden import read_item


class EvalError(Exception):
    pass


def run_items(
    langfuse: Langfuse,
    *,
    name: str,
    run_name: str,
    description: str,
    items: list[dict] | list[DatasetItem],
    task: Callable[[str, str], dict],
    evaluators: list[Callable],
    label: str,
    metadata: dict[str, str],
) -> dict[str, dict]:
    failures = []

    def run_item(*, item: dict | DatasetItem, **kwargs) -> dict:
        question_id, question = read_item(item)
        try:
            return task(question_id, question)
        except Exception as error:
            failures.append(f"{question_id} with {label} failed: {error}")
            raise

    experiment = langfuse.run_experiment(
        name=name,
        run_name=run_name,
        description=description,
        data=items,
        task=run_item,
        evaluators=evaluators,
        max_concurrency=1,
        metadata=metadata,
    )
    if failures:
        raise EvalError("\n".join(failures))

    results = {}
    for result in experiment.item_results:
        question_id, _ = read_item(result.item)
        results[question_id] = result.output
    return results
