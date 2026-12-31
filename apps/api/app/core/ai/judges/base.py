from dataclasses import dataclass
from decimal import Decimal
from typing import Literal, Protocol

from langfuse import get_client, observe

Criterion = Literal["gap_disclosure", "faithfulness", "citation_correctness", "answer_correctness"]
Coverage = Literal["everything", "part", "nothing"]


@dataclass(frozen=True)
class JudgeRequest:
    criterion: Criterion
    question: str
    passages: list[dict]
    answer: str
    reference_answer: str
    covered: Coverage


@dataclass(frozen=True)
class JudgeReply:
    verdict: bool
    justification: str
    input_tokens: int
    output_tokens: int
    cost: Decimal
    prompt_version: str


class JudgeError(Exception):
    def __init__(self, message: str, cost: Decimal = Decimal(0)) -> None:
        super().__init__(message)
        self.cost = cost


class Judge(Protocol):
    model_name: str

    def judge(self, request: JudgeRequest) -> JudgeReply: ...


def get_judge(is_local: bool = False) -> Judge:
    if is_local:
        from app.core.ai.judges.ollama import OllamaJudge

        return OllamaJudge()
    from app.core.ai.judges.openrouter import OpenRouterJudge

    return OpenRouterJudge()


@observe(name="judge", as_type="generation", capture_input=False, capture_output=False)
def judge_answer(judge: Judge, request: JudgeRequest) -> JudgeReply:
    langfuse = get_client()
    langfuse.update_current_generation(
        name=f"judge-{request.criterion}",
        model=judge.model_name,
        input={"criterion": request.criterion, "question": request.question, "answer": request.answer},
    )
    try:
        reply = judge.judge(request)
    except JudgeError as error:
        langfuse.update_current_generation(
            level="ERROR",
            status_message=str(error),
            cost_details={"total": float(error.cost)},
        )
        raise

    langfuse.update_current_generation(
        version=reply.prompt_version,
        output={"verdict": reply.verdict, "justification": reply.justification},
        usage_details={"input": reply.input_tokens, "output": reply.output_tokens},
        cost_details={"total": float(reply.cost)},
        metadata={"prompt_version": reply.prompt_version},
    )
    return reply
