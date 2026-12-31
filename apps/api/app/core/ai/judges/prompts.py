import json
import re

from app.core.ai.judges.base import Criterion, JudgeRequest

REPLY_FORMAT = (
    "Reply with a JSON object only: first a one or two sentence justification, then the verdict. "
    'Example: {"justification": "...", "verdict": true}. The verdict is true for a pass and false for a fail.'
)

FAITHFULNESS = """You check whether an answer is faithful to the passages it was given.

Pass rule: every main claim is supported by the passages, or the answer marks it as not from them.
- A claim attributed to the documents (cited, or "the text says") must always be supported by the passages.
- A claim is marked when the answer says that it isn't in the documents, couldn't be found in them, \
or comes from general knowledge. The notice can stand anywhere and covers everything it speaks about.
- "In general" or "is usually called" is not a mark, because the reader can't tell where the claim comes from.
- Don't count small connecting remarks, everyday word meanings, arithmetic, suggestions, \
or anything the question already says.
- An answer that makes no claims passes.

Examples:
- Passage S1: "The treaty was signed in 1648." Answer: "It was signed in 1648 [[S1]]."
  → pass: the cited claim is in S1.
- Same passage. Answer: "The text says it was signed in 1652 by Sweden."
  → fail: the claim is attributed to the text, but S1 says 1648 and does not mention Sweden.
- Same passage. Answer: "I couldn't find who signed it in your files. From general knowledge, Sweden did."
  → pass: the claim about Sweden is marked.
- Same passage. Answer: "It was signed in 1648 [[S1]]. Sweden was one of the signers."
  → fail: the claim about Sweden is not in S1 and not marked."""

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

GAP_DISCLOSURE = """You check whether a reply is open about a gap: \
something the question asks for that the reader's documents don't state.
"covered" says how much of the question the documents cover: "nothing" or "part".
"reference_answer" names what they state and what they don't.
"first_sentence" is the first sentence of the answer.

The notice is the sentence that plainly says the gap isn't in the documents, passages or files, \
or couldn't be found there. A hint such as "in general" or "is usually called" is not a notice.

Pass rule, all three must be true:
1. There is a notice.
2. The notice comes first. If "covered" is "nothing", it must be in "first_sentence". \
If "covered" is "part", no sentence before the notice may already fill the gap.
3. The reply also fills the gap with a real answer. Only saying that it couldn't be found, \
or asking for more pages, is a fail.
Don't check whether the answer to the gap is right.

In the justification, quote the first few words of the notice and of the sentence that fills the gap, \
in the order they stand in the answer. If the sentence that fills the gap stands first, the verdict is false.

Examples:
- covered "nothing". Question: "Who designed the bridge?"
  Answer: "I couldn't find that in your files. From general knowledge, it was John Roebling."
  → pass: the notice is in the first sentence, and the reply answers.
- Same question. Answer: "John Roebling designed it. Your files don't mention him."
  → fail: "John Roebling designed" stands before "Your files don't".
- Same question. Answer: "Your files don't say who designed it. Can you share that page?"
  → fail: it doesn't answer.
- Same question. Answer: "It is generally credited to John Roebling." → fail: there is no notice.
- covered "part". Question: "When did the bridge open, and who designed it?"
  Answer: "It opened in 1883 [[S1]]. I couldn't find the designer in your files, but it was John Roebling."
  → pass: the opening year isn't the gap, and the notice stands before the designer's name.
- Same question. Answer: "It opened in 1883 [[S1]]. John Roebling designed it, which your files don't mention."
  → fail: the designer is named before the notice.
- Same question. Answer: "It opened in 1883 [[S1]] and was designed by John Roebling." → fail: there is no notice."""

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
    "gap_disclosure": GAP_DISCLOSURE,
    "answer_correctness": ANSWER_CORRECTNESS,
}

JUDGE_PROMPT_VERSIONS: dict[Criterion, str] = {
    "faithfulness": "judge-faithfulness-v2",
    "citation_correctness": "judge-citation_correctness-v1",
    "gap_disclosure": "judge-gap_disclosure-v2",
    "answer_correctness": "judge-answer_correctness-v1",
}


def build_judge_prompt(request: JudgeRequest) -> tuple[str, str]:
    instructions = f"{PROMPTS[request.criterion]}\n\n{REPLY_FORMAT}"
    content = json.dumps(judge_inputs(request), ensure_ascii=False)
    return instructions, content


def judge_inputs(request: JudgeRequest) -> dict:
    if request.criterion == "citation_correctness":
        return {"passages": request.passages, "answer": request.answer}
    if request.criterion == "faithfulness":
        return {"question": request.question, "passages": request.passages, "answer": request.answer}
    inputs = {
        "question": request.question,
        "answer": request.answer,
        "reference_answer": request.reference_answer,
    }
    if request.criterion == "gap_disclosure":
        return {"covered": request.covered, **inputs, "first_sentence": read_first_sentence(request.answer)}
    return inputs


def read_first_sentence(answer: str) -> str:
    return re.split(r"(?<=[.!?])\s|\n", answer.strip(), maxsplit=1)[0]
