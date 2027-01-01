# Evals

The main results are in the [README](../README.md#results-evals). How the evals work is in [architecture.md](architecture.md), under "Evals".

## Parsers

A new parser replaces today's if its Hit@5 is higher on the 30 messy questions, and at most 2 questions lower on the 70 clean ones. If both pass, the one with more correct answers on the messy questions wins, unless the difference is within chance. Then the faster one does.

| 2026-12-31 | pdfium | pdfium + RapidOCR | Docling |
| :--- | :--- | :--- | :--- |
| Hit@5, messy (30) | 8 | 26 | 26 |
| Hit@5, clean (70) | 65 | 66 | 64 |
| Correct answers, messy (30)* | 9 | 27 | **29** |
| Scanned page | can't read it | 4 to 7 s | 7 to 16 s |
| PDF page with stored text | 0.03 s | 0.05 s | 2.3 s |
| Slide | 0.02 s | 0.7 s | 0.7 s |
| All 354 pages | 7 s | 10 min | 16 min |
| Peak memory | 292 MB | 766 MB | 2,842 MB |

\* From an earlier run the same day. Speed and memory are from 2026-12-30, on a laptop.

**pdfium + RapidOCR is used**, locally and on Google Cloud. Docling has two more correct answers, which is within chance, but a page with stored text takes it about 50 times as long. On Google Cloud it took 3.4 s for such a page and 12 s for a scanned one, so a 1,000-page book would need an hour. Docling was the choice until 2027-01-01 and can still be run in the evals.

## Figure descriptions

GPT-6 Luna describes each figure once while indexing, for about $0.00014 and 0.4 seconds. Correct answers before and after:

| | pdfium | pdfium + RapidOCR | Docling |
| :--- | :--- | :--- | :--- |
| All (100) | 64 → 74 | 90 → 91 | 93 → 94 |
| Diagram (20) | 5 → 14 | 13 → 17 | 17 → 18 |
| No answer (10), by the old rule that only refusing is right | 5 → 3 | 6 → 4 | 7 → 6 |

The catch: a misread figure now gives a wrong answer with a citation, where the AI used to say it couldn't see the picture.

## Can the judge be trusted?

I labelled 80 answers from the 2026-12-10 run of an earlier eval and compared them with the judge's verdicts. The target is Cohen's κ of at least 0.6. The citation and answer rules haven't changed since.

| Criterion | Labels | Agreement | Cohen's κ |
| :--- | :--- | :--- | :--- |
| Citation correctness | 47 | 91.5% | 0.80 |
| Answer correctness | 50 | 92.0% | 0.56 |

Answer correctness is still below the target.

**Gap disclosure and faithfulness** got new rules on 2026-12-31 and haven't been checked by hand yet:

- **Gap disclosure:** the reply says that it couldn't find something in the reader's files before it answers from general knowledge. Only refusing, or saying so afterwards, fails.
- **Faithfulness:** every main claim is in the passages, or the reply says that it isn't from the files.

## Telling the reader about gaps

Three chat prompts on the same passages, with the same judge rule. Claude also read all 30 replies of each run:

| Gap disclosure | `chat-v5` | `chat-v6` | `chat-v7` |
| :--- | :--- | :--- | :--- |
| Not covered (20), by the judge | 2 | 17 | 17 |
| Partly covered (10), by the judge | 1 | 6 | 8 |
| Not covered (20), read by Claude | 2 | 17 | 17 |
| Partly covered (10), read by Claude | 0 | 6 | 6 |
| Answer correctness (100) | 93 | 94 | 94 |

- `chat-v5` asked the reader for the missing part instead of answering. `chat-v6` says what's missing first. `chat-v7` adds an example and clearer rules.
- With `chat-v7`, all 30 replies say what's missing and answer it. The seven that fail say so after the answer.
- The target was 18 and 9, so a prompt alone doesn't reach it.

## Limits

- Each messy document has 10 questions, so one question moves its score by 10 points.
- The same questions are used to improve the app and to score it.
- AI wrote the questions and labelled their evidence. A person still has to check a sample of the labels.

## Running them

In `apps/api`, with the local stack running. The first two stop at $2.00, the last at $0.25.

```
uv run python -m evals.retrieval gpt-6-luna --parser docling
uv run python -m evals.generation gpt-6-luna <retrieval results file>
uv run python -m evals.intent gpt-6-luna --user <id>
uv run python -m evals.retrieval.rescore <retrieval results file>
```

- **Parsers:** `pdfium` (default), `rapidocr` or `docling`. `rapidocr` needs `uv sync --group parsers`, and `docling` needs `uv sync --group docling`.
- **Keys:** the chat model's, `VOYAGE_API_KEY` for retrieval and `OPENROUTER_API_KEY` for generation. With `qwen3:4b` everything runs on Ollama for free, which only shows that the eval works.
- **Options:** `--questions <id> <id>`, `--compare <file>` and `--resume <file>` for the first two, and `--reindex` for retrieval, which also measures indexing speed and memory.
- **Results:** files in `evals/data/results/`, and experiments in the local Langfuse at `http://localhost:3100`.
