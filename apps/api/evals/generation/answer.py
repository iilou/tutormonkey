import time
from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from langfuse import Evaluation, Langfuse
from langfuse.api import DatasetItem
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.ai.chat.base import ChatFinished, ChatProviderError, TextDelta, get_chat_provider, stream_chat
from app.core.ai.chat.models import ChatModel
from app.core.ai.judges.base import Judge
from app.core.models import AiUsage
from app.core.schemas import CitationOut
from app.core.usage import record_usage
from app.features.chat.prompt import build_prompt, find_cited_sources
from app.features.chat.schemas import LibraryPassage
from evals.common.experiment import EvalError, run_items
from evals.generation.judging import JudgeSpend, judge_result, send_verdict_scores
from evals.generation.progress import Progress, save_answer

SPEND_CAP_ERROR = "The run has spent ${spent:.5f}, which reached --max-usd ${limit}. Pass --limit or raise --max-usd."
ANSWER_ATTEMPTS = 3
RETRY_PAUSE_SECONDS = 10


@dataclass(frozen=True)
class GenerationRun:
    id: str
    split: str
    golden_file: str
    user_id: UUID
    max_usd: Decimal
    spent_before: Decimal
    judge: Judge | None
    judge_spend: JudgeSpend
    progress: Progress


def score_checks(*, output: dict, **kwargs) -> list[Evaluation]:
    return [Evaluation(name=name, value=value, data_type="BOOLEAN") for name, value in output["checks"].items()]


GENERATION_EVALUATORS = [score_checks]


def run_generator(
    langfuse: Langfuse,
    db: Session,
    model: ChatModel,
    run: GenerationRun,
    items: list[dict] | list[DatasetItem],
    rows: dict[str, dict],
    evidence: dict[str, list[LibraryPassage]],
    sent_passages: dict[str, list[dict]],
) -> dict[str, dict]:
    def answer_item(question_id: str, question: str) -> dict:
        row = rows[question_id]
        result = answer_with_retries(db, run, model, question, evidence[question_id])
        result["checks"] = check_answer(row["answerable"], result)
        result["trace_id"] = langfuse.get_current_trace_id()
        if run.judge is not None:
            result["judge_model"] = run.judge.model_name
            result["verdicts"] = judge_result(
                run.judge,
                row,
                sent_passages[question_id],
                result["answer"],
                run.judge_spend,
                lambda: check_spend(db, run),
            )
            if result["trace_id"] is not None:
                send_verdict_scores(langfuse, result["trace_id"], run.judge.model_name, result["verdicts"])
        save_answer(run.progress, model.id, question_id, result)
        return result

    return run_items(
        langfuse,
        name="generation",
        run_name=f"{run.id}_{model.id}",
        description=f"Answers by {model.id} on the {run.split} split of {run.golden_file}",
        items=items,
        task=answer_item,
        evaluators=GENERATION_EVALUATORS,
        label=model.id,
        metadata={"generator": model.id, "split": run.split, "golden_file": run.golden_file},
    )


def answer_with_retries(
    db: Session,
    run: GenerationRun,
    model: ChatModel,
    question: str,
    passages: list[LibraryPassage],
) -> dict:
    for attempt in range(1, ANSWER_ATTEMPTS + 1):
        check_spend(db, run)
        try:
            return answer_question(db, run.user_id, model, question, passages)
        except ChatProviderError:
            is_last_attempt = attempt == ANSWER_ATTEMPTS
            if is_last_attempt:
                raise
            time.sleep(RETRY_PAUSE_SECONDS)
    raise EvalError("The question was never attempted.")


def answer_question(
    db: Session,
    user_id: UUID,
    model: ChatModel,
    question: str,
    passages: list[LibraryPassage],
) -> dict:
    request, sources = build_prompt(model, question, [], [], passages)
    started = time.perf_counter()
    first_token_seconds = None
    parts: list[str] = []
    finished: ChatFinished | None = None
    for event in stream_chat(get_chat_provider(model), request):
        if isinstance(event, TextDelta):
            if first_token_seconds is None:
                first_token_seconds = round(time.perf_counter() - started, 3)
            parts.append(event.text)
        else:
            finished = event
    seconds = round(time.perf_counter() - started, 3)
    if finished is None:
        raise EvalError("The model didn't report its token usage.")

    cost = model.cost(finished.input_tokens, finished.output_tokens)
    record_usage(
        db,
        user_id=user_id,
        kind="chat",
        model=model.id,
        input_tokens=finished.input_tokens,
        output_tokens=finished.output_tokens,
        cost=cost,
    )
    db.commit()

    reply = "".join(parts)
    return {
        "answer": reply,
        "sources": describe_sources(sources, passages),
        "cited": [source.source_id for source in find_cited_sources(reply, sources)],
        "hit_output_limit": finished.hit_output_limit,
        "input_tokens": finished.input_tokens,
        "output_tokens": finished.output_tokens,
        "cost_usd": float(cost),
        "seconds": seconds,
        "ttft_seconds": first_token_seconds,
        "prompt_version": request.prompt_version,
    }


def describe_sources(sources: list[CitationOut], passages: list[LibraryPassage]) -> list[dict]:
    described = []
    for source, passage in zip(sources, passages, strict=False):
        described.append({**source.model_dump(mode="json"), "chunk_id": str(passage.chunk_id)})
    return described


def check_answer(answerable: bool, result: dict) -> dict[str, int]:
    cites_anything = int(bool(result["cited"]))
    checks = {"cut_off": int(result["hit_output_limit"])}
    if answerable:
        checks["cited"] = cites_anything
    else:
        checks["cited_when_unanswerable"] = cites_anything
    return checks


def check_spend(db: Session, run: GenerationRun) -> None:
    spent = spent_by_user(db, run.user_id) - run.spent_before + run.judge_spend.total
    if spent >= run.max_usd:
        raise EvalError(SPEND_CAP_ERROR.format(spent=spent, limit=run.max_usd))


def spent_by_user(db: Session, user_id: UUID) -> Decimal:
    query = select(func.coalesce(func.sum(AiUsage.cost), 0)).where(AiUsage.user_id == user_id)
    return Decimal(db.scalar(query))
