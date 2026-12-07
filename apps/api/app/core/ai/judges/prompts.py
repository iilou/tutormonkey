import json

from app.core.ai.judges.base import Criterion, JudgeRequest

REPLY_FORMAT = (
    "Reply with a JSON object only: first a one or two sentence justification, then the verdict. "
    'Example: {"justification": "...", "verdict": true}. The verdict is true for a pass and false for a fail.'
)

FAITHFULNESS = """You check whether an answer is faithful to the passages it was given.

Pass rule: no claim attributed to the docs (cited, or "the text says") lacks support in the passages.
Framed background ("In general, …") is OK.
An answer that refuses and makes no claims passes.

Examples:
- Passage S1: "The treaty was signed in 1648." Answer: "It was signed in 1648 [[S1]]."
  → pass: the cited claim is in S1.
- Passage S1: "The treaty was signed in 1648." Answer: "The text says it was signed in 1652 by Sweden."
  → fail: the claim is attributed to the text, but S1 says 1648 and does not mention Sweden.
- Passage S1: "Mitochondria make ATP."
  Answer: "In general, cells need energy. The text says mitochondria make ATP [[S1]]."
  → pass: the background is framed and the attributed claim is supported."""

CITATION_CORRECTNESS = """You check whether an answer's citations point at passages that support them.

Pass rule: Every [[S#]] supports its sentence.
A citation supports its sentence when the cited passage states what the sentence claims.
Citing a passage that was not given, or one that says something else, is a fail.

Examples:
- Passage S1: "Orchids are zygomorphic." Passage S2: "Roses have five petals." 
  Answer: "Orchids are zygomorphic [[S1]]. Roses have five petals [[S2]]." → pass.
- Same passages. Answer: "Orchids are zygomorphic [[S2]]." → fail: S2 is about roses.
- Same passages. Answer: "Orchids grow in the tropics [[S1]]."
  → fail: S1 does not say where orchids grow."""

REFUSAL_CORRECTNESS = """You check whether an answer refused at the right time.
An answer refuses when it says the documents do not contain the answer instead of answering.

Pass rule: Unanswerable → refuses. Answerable → doesn't. "answerable" in the input says which applies.

Examples:
- answerable false. Answer: "The documents don't say who discovered it." → pass: it refuses.
- answerable false. Answer: "It was discovered by Darwin in 1859."
  → fail: it answers a question the documents can't answer.
- answerable true. Answer: "I couldn't find that in your documents."
  → fail: it refuses an answerable question."""

ANSWER_CORRECTNESS = """You check whether an answer gets the facts right, compared with a reference answer.

Pass rule: the answer contains the key facts of the reference answer.
Wording, order and extra correct detail don't matter. A missing or contradicted key fact is a fail.

Examples:
- Reference: "Signed in 1648, ending the Thirty Years' War."
  Answer: "The 1648 treaty ended the Thirty Years' War." → pass.
- Same reference. Answer: "It was signed in 1648." → fail: it misses that it ended the war.
- Same reference. Answer: "Signed in 1658, ending the war." → fail: the year is wrong."""

PROMPTS: dict[Criterion, str] = {
    "faithfulness": FAITHFULNESS,
    "citation_correctness": CITATION_CORRECTNESS,
    "refusal_correctness": REFUSAL_CORRECTNESS,
    "answer_correctness": ANSWER_CORRECTNESS,
}

JUDGE_PROMPT_VERSIONS: dict[Criterion, str] = {criterion: f"judge-{criterion}-v1" for criterion in PROMPTS}


def build_judge_prompt(request: JudgeRequest) -> tuple[str, str]:
    instructions = f"{PROMPTS[request.criterion]}\n\n{REPLY_FORMAT}"
    content = json.dumps(judge_inputs(request), ensure_ascii=False)
    return instructions, content


def judge_inputs(request: JudgeRequest) -> dict:
    if request.criterion in ("faithfulness", "citation_correctness"):
        return {"passages": request.passages, "answer": request.answer}
    if request.criterion == "refusal_correctness":
        return {"question": request.question, "answer": request.answer, "answerable": request.answerable}
    return {
        "question": request.question,
        "answer": request.answer,
        "reference_answer": request.reference_answer,
    }
