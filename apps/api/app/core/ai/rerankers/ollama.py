import math
from decimal import Decimal

import httpx
import ollama

from app.core.ai.rerankers.base import RerankError, Reranking

OLLAMA_URL = "http://127.0.0.1:11434"
TIMEOUT_SECONDS = 20

INSTRUCTION = "Given a reader's question, judge whether this library passage helps answer it."
PROMPT_TEMPLATE = (
    "<|im_start|>system\n"
    "Judge whether the Document meets the requirements based on the Query and the Instruct provided. "
    'Note that the answer can only be "yes" or "no".<|im_end|>\n'
    "<|im_start|>user\n"
    "<Instruct>: {instruction}\n"
    "<Query>: {query}\n"
    "<Document>: {document}<|im_end|>\n"
    "<|im_start|>assistant\n"
    "<think>\n\n</think>\n\n"
)


class OllamaReranker:
    model_name = "qwen3:0.6b"
    usd_per_million_tokens = Decimal(0)

    def __init__(self) -> None:
        self.client = ollama.Client(host=OLLAMA_URL, timeout=TIMEOUT_SECONDS)

    def rerank(self, query: str, documents: list[str]) -> Reranking:
        scores = [self.score(query, document) for document in documents]
        return Reranking(scores=scores, tokens=0)

    def score(self, query: str, document: str) -> float:
        prompt = PROMPT_TEMPLATE.format(instruction=INSTRUCTION, query=query, document=document)
        try:
            response = self.client.generate(
                model=self.model_name,
                prompt=prompt,
                raw=True,
                options={"num_predict": 1, "temperature": 0},
                logprobs=True,
                top_logprobs=20,
            )
        except (ollama.ResponseError, ConnectionError, httpx.HTTPError):
            raise RerankError(f"Ollama isn't running, or {self.model_name} isn't installed.") from None

        if not response.logprobs:
            raise RerankError("Ollama returned no logprobs for reranking.")
        first_token = response.logprobs[0]
        return yes_probability(first_token.top_logprobs or [first_token])


def yes_probability(top_logprobs) -> float:
    yes_logprob = None
    no_logprob = None
    for candidate in top_logprobs:
        word = candidate.token.strip().lower()
        if word == "yes" and yes_logprob is None:
            yes_logprob = candidate.logprob
        if word == "no" and no_logprob is None:
            no_logprob = candidate.logprob

    yes_weight = 0.0
    if yes_logprob is not None:
        yes_weight = math.exp(yes_logprob)
    no_weight = 0.0
    if no_logprob is not None:
        no_weight = math.exp(no_logprob)

    total = yes_weight + no_weight
    if total == 0:
        return 0.0
    return yes_weight / total
