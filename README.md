# TutorMonkey

A private document reader with AI chat over the open document and your whole library.

- Architecture: [docs/architecture.md](docs/architecture.md)

## Evaluation

Measured on the dev split of golden set v2: 136 questions (117 answerable, 19 unanswerable) over a frozen corpus of 8 computer-science PDFs (`apps/api/evals/data/corpus/v2`). The golden questions were written by an LLM and imported with quote checks; a human-written set is planned. Numbers are means with 95% bootstrap confidence intervals.

### Retrieval (2026-12-06)

Top 5 passages per question, scored on the 117 answerable questions. Embeddings `voyage-4-lite`, reranker `rerank-3-lite`.

| Strategy | Hit@5 | MRR | nDCG@5 | Precision@5 |
| :--- | :--- | :--- | :--- | :--- |
| Keyword (BM25) | 0.761 [0.684, 0.838] | 0.494 | 0.460 | 0.207 |
| Dense | 0.906 [0.855, 0.957] | 0.699 | 0.631 | 0.265 |
| Hybrid | 0.889 [0.829, 0.940] | 0.642 | 0.598 | 0.260 |
| Dense + rerank | 0.974 [0.940, 1.000] | 0.828 | 0.754 | 0.308 |
| **Hybrid + rerank (shipped)** | **0.983 [0.957, 1.000]** | **0.835** | **0.767** | **0.315** |

Hit@5 and MRR count only passages that answer the question; Precision@5 also counts partly relevant ones; nDCG@5 weights by relevance grade. Reranking adds the most: it lifts MRR from 0.64 to 0.84 over plain hybrid search.

### Generation (2026-12-07)

Both models answer every question from the same five passages (hybrid + rerank), through the app's real prompt. One judge from a third model family, DeepSeek V4 Flash 0731, grades every answer from both, so its biases fall on both equally. Each criterion is a pass/fail verdict with a written reason.

| Metric | GPT-6 Luna | Claude Haiku 5.5 | Haiku − Luna |
| :--- | :--- | :--- | :--- |
| Refusal correctness | 94.9% | 99.3% | **+4.4 pts [+1.5, +8.1]** |
| Faithfulness | 95.6% | 100% | **+4.4 pts [+1.5, +8.1]** |
| Citation correctness | 94.0% | 96.6% | +2.6 pts [−2.6, +7.8] |
| Answer correctness | 98.3% | 98.3% | 0 [−2.6, +2.6] |
| Cost per 1,000 answers | $0.24 | $0.53 | 2.2× |
| Seconds per answer | 1.0 | 3.0 | 3× |
| Output tokens per answer | 106 | 496 | 4.7× |

Haiku is better at staying inside the documents: Luna answered 7 of the 19 unanswerable questions from general knowledge instead of refusing, which accounts for most of its refusal and faithfulness gap. Luna is cheaper, faster and more concise, and the two are level on answer correctness. Treat the judge's verdicts as provisional until they are calibrated against human labels.

### Running the evals

In `apps/api`, with the corpus indexed under an eval user:

- `uv run python -m evals.retrieval --user <id>` scores every retrieval strategy; `uv run pytest evals/retrieval/test_gate.py` checks the result against the baseline.
- `uv run python -m evals.generation --user <id> --trace` answers and judges the dev split (about $0.25; needs OpenAI, Anthropic and OpenRouter keys). `--resume <progress file>` finishes a stopped run.
- `uv run python -m evals.judge --answers <generation answers file> --trace` re-judges saved answers without generating again.
- Deploying: [docs/deploy.md](docs/deploy.md)
