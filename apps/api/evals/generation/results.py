from decimal import Decimal
from pathlib import Path
from typing import Literal

from app.core.ai.judges.base import Criterion
from evals.shared.run_files import QuestionResult, Record, Run, RunInfo, read_run
from evals.shared.usage import Usage

SavedCriterion = Criterion | Literal["refusal_correctness"]
FIRST_JUDGE_PROMPTS: dict[SavedCriterion, str] = {
    "refusal_correctness": "judge-refusal_correctness-v1",
    "faithfulness": "judge-faithfulness-v1",
    "citation_correctness": "judge-citation_correctness-v1",
    "answer_correctness": "judge-answer_correctness-v1",
}


class GenerationInfo(RunInfo):
    retrieval_file: str
    parser: str
    model: str
    judge_model: str
    chat_prompt: str
    judge_prompts: dict[SavedCriterion, str] = FIRST_JUDGE_PROMPTS


class Verdict(Record):
    passed: bool | None
    justification: str
    cost_usd: Decimal = Decimal(0)


class Answer(QuestionResult):
    answer: str = ""
    was_cut_off: bool = False
    cited: list[str] = []
    verdicts: dict[SavedCriterion, Verdict]
    usage: Usage = Usage()
    first_token_seconds: float | None = None
    seconds: float | None = None

    @property
    def cost_usd(self) -> Decimal:
        return self.usage.cost_usd + sum(verdict.cost_usd for verdict in self.verdicts.values())

    def passed(self, criterion: Criterion) -> bool | None:
        verdict = self.verdicts.get(criterion)
        return verdict.passed if verdict is not None else None


GenerationRun = Run[GenerationInfo, Answer]


def read_generation_run(path: Path) -> GenerationRun:
    return read_run(path, GenerationInfo, Answer, "evals.generation")
