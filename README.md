# TutorMonkey — chat with your course material, with answers cited to the page

[live demo](#) _(coming soon)_ · [90-sec demo GIF](#demo) · [eval report](#results-evals)

## The problem

University students read lecture PDFs, slide decks and textbooks, then ask ChatGPT about them and get answers from general knowledge that may not match what their course teaches. TutorMonkey is a reader for your own course files with an AI chat that answers only from those files. Every claim links to the page or slide it came from, and when the files don't cover a question, it says so instead of guessing. Ask in the chat and it also quizzes you on a document, a page range or a topic, right in the reply, and checks your answers against the same pages.

## Demo

> [!NOTE]
> **Demo GIF coming soon.** It will show the real flow in under 90 seconds: upload a lecture PDF, ask a question, get a cited answer, click the citation to jump to the page.

## Architecture

```mermaid
flowchart LR
    subgraph upload["Upload and indexing"]
        file["PDF or PowerPoint file"] -->|"signed URL"| r2[("Cloudflare R2")]
        r2 --> worker["Indexing Lambda via SQS<br/>chunk, embed (voyage-4-lite)"]
        worker --> pg[("Postgres<br/>pgvector + full-text")]
    end

    subgraph chat["Answering a question"]
        question["Question + passage being read"] --> rewrite["Understand the message:<br/>standalone query, quiz or not"]
        rewrite --> bm25["BM25 keyword search<br/>top 25"]
        rewrite --> dense["Dense vector search<br/>top 25"]
        bm25 --> rrf["Reciprocal rank fusion"]
        dense --> rrf
        rrf --> rerank["Rerank (rerank-3-lite)<br/>keep top 5"]
        rerank --> llm["Chat model the reader picks<br/>(Claude or GPT)"]
        llm -->|"SSE stream"| answer["Answer with [[S1]] citations<br/>that open the page"]
    end

    pg --> bm25
    pg --> dense
```

- **Backend:** FastAPI with one folder per feature. In production, documents are indexed by a Lambda fed from SQS, with a sweeper for lost jobs. Locally, a worker polls Postgres with `FOR UPDATE SKIP LOCKED`.
- **Frontend:** Next.js and React Query. PDFs render with pdf.js, slide decks in the browser.
- **Auth and data:** Neon Auth, Neon Postgres with pgvector, private R2 storage. Every query is scoped to the signed-in user.
- **Observability:** every chat reply, indexing run and eval question is traced to Langfuse with tokens, cost and latency.

Full detail: [docs/architecture.md](docs/architecture.md).

## Results (evals)

The eval covers the questions chat got wrong before this work: named figures, facts only drawn in a picture, scanned pages and messy layouts. An earlier, easier eval on eight clean computer-science PDFs is in the git history.

110 questions, written by AI in the way a student would ask them, about ten chapters of one CC BY biology textbook ([`apps/api/evals/data/documents`](apps/api/evals/data/documents)). Four are clean PDFs and three are slide decks. The other three are messy on purpose: a scan, a crooked scan and a three-column layout.

| Questions | Count | What makes them hard |
| :--- | :--- | :--- |
| Simple | 30 | One fact from one page |
| Memory | 30 | Only make sense with a turn from 1, 3, 5 or 10 turns ago |
| Diagram | 20 | The answer is only drawn in a figure |
| Multi-hop | 20 | Need two pages, half of them from two documents |
| No answer | 10 | No document answers them, so the AI has to say so |

Each question is labelled with the facts its answer needs, and each fact with the quotes or figures that state it. It goes through the same functions as in the app. Search is scored on the five passages it returns, without a model:

- **Hit@5:** the passages cover every fact.
- **MRR:** 1 divided by the rank of the first passage that states a fact.
- **Precision@5:** the share of the passages that are useful. It stays low, because most questions need one fact.
- **nDCG@5:** how close the order is to the best possible one. Evidence that answers the question counts double, related evidence once.

The answer is scored separately:

- **Answer correct:** a judge model, DeepSeek V4 Flash 0731, compares the answer with a reference answer. For a no-answer question, it checks that the AI said it couldn't find it.

The judge also checks that the answer is faithful to its passages and that each citation supports its sentence.

The first three runs below are from before figures were indexed, so their Hit@5 leaves out the 22 questions that need a figure. It covers 78 questions, 54 of them on clean documents and 24 on messy ones. "Answer correct" always covers all 100.

### Baseline (2026-12-30)

Today's parser (pdfium and python-pptx) with GPT-6 Luna, `voyage-4-lite` and `rerank-3-lite`. The baseline ran twice to see how much changes by chance. Where the two runs differ, both scores are shown.

| Questions | Hit@5 | Answer correct |
| :--- | :--- | :--- |
| **All (100)** | **72%** | **65%, 64%** |
| Clean documents (70) | 93% | 84% |
| Messy documents (30) | 25% | 20%, 17% |
| Clean PDF (40) | 91% | 88%, 90% |
| Slides (30) | 95% | 80%, 77% |
| Scanned (10) | 0% | 0% |
| Scanned and distorted (10) | 0% | 0% |
| Three columns (10) | 75% | 60%, 50% |
| Simple (30) | 80% | 80% |
| Memory (30) | 67% | 70% |
| – 1 turn ago (10) | 80% | 80% |
| – 3 turns ago (10) | 80% | 80% |
| – 5 turns ago (5) | 20% | 40%, 60% |
| – 10 turns ago (5) | 60% | 60%, 40% |
| Diagram (20) | – | 25% |
| Multi-hop (20) | 67% | 75%, 70% |
| No answer (10) | | 40%, 50% |

| Check | Passed |
| :--- | :--- |
| Faithful to the passages | 89%, 93% |
| Citations support their sentences | 93% |
| Cites a source | 84%, 88% |

- **Scans can't be read at all.** Both scanned documents fail to index, so their 20 questions, and 2 of the 10 no-answer ones, count as wrong.
- **Diagrams are the biggest gap on readable documents.** The answer is in a picture the AI never sees.
- **Luna often answers from general knowledge** when the documents don't cover a question, instead of saying so.
- **Chance:** no question changed on Hit@5. On answer correct, 8 of 110 did, 4 each way. Small groups can move by 10 or 20 points on one question.
- **Cost:** $0.06 per run, of which $0.02 is the judge. Indexing took 0.02 seconds per page and 292 MB of memory at its peak.

### Light OCR (2026-12-30)

The same parsers, plus RapidOCR on scanned pages and on the pictures in slides. It runs on our own machine. One run with the same models, next to the second baseline run:

| Questions | Hit@5 | Answer correct |
| :--- | :--- | :--- |
| **All (100)** | **72% → 91%** | **64% → 90%** |
| Clean documents (70) | 93% → 93% | 84% → 90% |
| Messy documents (30) | 25% → 88% | 17% → 90% |
| Clean PDF (40) | 91% → 97% | 90% → 90% |
| Slides (30) | 95% → 86% | 77% → 90% |
| Scanned (10) | 0% → 88% | 0% → 90% |
| Scanned and distorted (10) | 0% → 88% | 0% → 100% |
| Three columns (10) | 75% → 88% | 50% → 80% |
| Simple (30) | 80% → 100% | 80% → 100% |
| Memory (30) | 67% → 83% | 70% → 90% |
| Diagram (20) | – | 25% → 65% |
| Multi-hop (20) | 67% → 89% | 70% → 100% |
| No answer (10) | | 50% → 60% |

- **Scans now work**, the crooked one included. Hit@5 went from wrong to right on 17 questions and from right to wrong on 2, both about slides.
- **Diagrams improved without a model looking at them**, because OCR reads the labels. What an arrow or a colour means is still lost.
- **The three-column file isn't read any differently.** It has stored text, so OCR never runs on it. Its gain comes from one question that also needs a scanned chapter, and from chance.
- **It is slow and needs more memory.** The two scans took 7 seconds per page in this run and about 4 with nothing else running, on a laptop processor. Peak memory was 766 MB, against 292 MB.
- **Cost:** $0.08.

### Docling (2026-12-30)

Docling reads the PDFs and the slide text: layout, reading order, tables and captions, with RapidOCR where a page has no stored text. It doesn't read pictures on slides, so those go through the same OCR as above. It also runs on our own machine. One run with the same models, next to the second baseline run and the light OCR run:

| Questions | Hit@5: baseline | Light OCR | Docling | Answer correct: baseline | Light OCR | Docling |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **All (100)** | 72% | 91% | **92%** | 64% | 90% | **93%** |
| Clean documents (70) | 93% | 93% | 94% | 84% | 90% | 93% |
| Messy documents (30) | 25% | 88% | 88% | 17% | 90% | 93% |
| Clean PDF (40) | 91% | 97% | 97% | 90% | 90% | 95% |
| Slides (30) | 95% | 86% | 91% | 77% | 90% | 90% |
| Scanned (10) | 0% | 88% | 88% | 0% | 90% | 90% |
| Scanned and distorted (10) | 0% | 88% | 88% | 0% | 100% | 100% |
| Three columns (10) | 75% | 88% | 88% | 50% | 80% | 90% |
| Simple (30) | 80% | 100% | 100% | 80% | 100% | 97% |
| Memory (30) | 67% | 83% | 83% | 70% | 90% | 90% |
| Diagram (20) | – | – | – | 25% | 65% | 85% |
| Multi-hop (20) | 67% | 89% | 94% | 70% | 100% | 100% |
| No answer (10) | | | | 50% | 60% | 70% |

| Speed and memory | Baseline | Light OCR | Docling |
| :--- | :--- | :--- | :--- |
| Scanned page, both parsers timed back to back | can't read it | 4 to 7 s | 7 to 16 s |
| Scanned page, in each eval run | can't read it | 7.0 s | 7.3 s |
| Page of a PDF with stored text, in the eval run | 0.03 s | 0.05 s | 2.3 s |
| Slide, in the eval run | 0.02 s | 0.7 s | 0.7 s |
| All 354 pages, in the eval run | 7 s | 10 min | 16 min |
| Peak memory | 292 MB | 766 MB | 2,842 MB |

- **It is slightly ahead of light OCR, mostly within chance.** 7 answers went from wrong to right and 3 from right to wrong. On the messy documents their Hit@5 is the same, and Docling has one more correct answer, 28 against 27.
- **The one clear gain is diagrams in PDFs with stored text.** Light OCR skips those pages. Docling reads the labels inside their figures.
- **The cost is time and memory:** about twice as long per scanned page, seconds instead of almost nothing on ordinary PDFs, and almost four times the memory.
- **Timings vary a lot** on this laptop, by up to two times between repeats of the same pages. The eval runs were at different times under different load, so the back-to-back row is the fairer comparison.
- **Cost:** $0.07.

### Figures (2026-12-31)

Each figure in a document is now cropped and described once by GPT-6 Luna while indexing, and "fig 9.13" in a question finds that figure by its number. Each parser was scored again with the same models. Before → after figures, one run each:

| Answer correct | Baseline parser | Light OCR | Docling |
| :--- | :--- | :--- | :--- |
| **All (100)** | **64% → 74%** | **90% → 91%** | **93% → 94%** |
| Clean documents (70) | 84% → 93% | 90% → 91% | 93% → 93% |
| Messy documents (30) | 17% → 30% | 90% → 90% | 93% → 97% |
| Clean PDF (40) | 90% → 95% | 90% → 92% | 95% → 95% |
| Slides (30) | 77% → 90% | 90% → 90% | 90% → 90% |
| Scanned (10) | 0% → 0% | 90% → 90% | 90% → 90% |
| Scanned and distorted (10) | 0% → 0% | 100% → 100% | 100% → 100% |
| Three columns (10) | 50% → 90% | 80% → 80% | 90% → 100% |
| Simple (30) | 80% → 80% | 100% → 100% | 97% → 100% |
| Memory (30) | 70% → 67% | 90% → 83% | 90% → 90% |
| Diagram (20) | 25% → 70% | 65% → 85% | 85% → 90% |
| – names a figure (10) | 30% → 70% | 50% → 80% | 90% → 90% |
| – doesn't name one (10) | 20% → 70% | 80% → 90% | 80% → 90% |
| Multi-hop (20) | 70% → 80% | 100% → 95% | 100% → 95% |
| No answer (10) | 50% → 30% | 60% → 40% | 70% → 60% |

| | Baseline parser | Light OCR | Docling |
| :--- | :--- | :--- | :--- |
| Figures described | 155 | 196 | 203 |
| Whole run | $0.08 | $0.11 | $0.10 |

Search on all 100 questions, now that figures can be found:

| | Baseline parser | Light OCR | Docling |
| :--- | :--- | :--- | :--- |
| **Hit@5** | 72% | **93%** | **93%** |
| – clean documents (70) | 91% | 94% | 96% |
| – messy documents (30) | 27% | 90% | 87% |
| – diagram (20) | 80% | 100% | 100% |
| – 5 turns ago (5) | 20% | 60% | 40% |
| – 10 turns ago (5) | 40% | 40% | 60% |
| MRR | 0.72 | 0.90 | 0.92 |
| Precision@5 | 0.29 | 0.36 | 0.35 |
| nDCG@5 | 0.70 | 0.89 | 0.90 |

- **Search is weakest on questions about something said 5 or 10 turns ago**, with every parser. On the other 90 questions, light OCR and Docling miss 2 each.
- **Figures fix diagram questions, and help most where the parser reads least.** The baseline parser gained 9 of 20. Of its 6 misses, 4 are about scans it can't read. Light OCR gained 4 and Docling 1, because both already read most labels.
- **The totals of light OCR and Docling moved by one answer, which is chance.** Two runs of the baseline parser with figures scored 75% and 74%, with 7 of 110 answers changed.
- **A misread figure now gives a wrong answer with a citation.** Before, the AI said it couldn't see the picture. It miscounts the affected people in a family tree (Figure 8.12) with every parser, and names the wrong disease on a crowded chromosome map (Figure 10.11) in half the runs.
- **No-answer questions got worse for all three parsers**, by 5 of 30 together. Luna often says the documents don't cover it, then answers from general knowledge anyway.
- **Cost and time:** about $0.00014 and 0.4 seconds per figure. All 155 figures cost $0.02.
- **Docling doesn't connect 5 figures to their number**, 3 in the three-column file and 2 in the clean scan. In the three-column file it joins the captions to the text next to them. Search still found the figure for every diagram question.

### Parser choice (2026-12-31)

A new parser replaces today's if its Hit@5 is higher on the 30 messy questions, and at most 2 questions lower on the 70 clean ones. If both new parsers pass, the one with more correct answers on the messy questions wins. Scores are from the runs with figures:

| Parser | Hit@5, messy (30) | Hit@5, clean (70) | Passes | Correct, messy (30) |
| :--- | :--- | :--- | :--- | :--- |
| Today's | 8 | 64 | | 9 |
| Light OCR | 27 | 66 | Yes | 27 |
| **Docling** | 26 | 67 | Yes | **29** |

A second run of today's parser with figures got 66 of the clean ones. Both new parsers pass against that too.

**Docling wins**, and the local stack now indexes with it. The margin over light OCR is two answers, which is within chance, and it costs more time and memory (see above). Production keeps today's parser until the move to Google Cloud.

### Judge calibration

The judge and its prompts are the ones from the earlier eval. I hand-labelled 80 answers from its 2026-12-10 run in Langfuse and compared my labels with the judge's verdicts on the same answers. Target: Cohen's κ ≥ 0.6.

| Criterion | Labels | Agreement | Cohen's κ |
| :--- | :--- | :--- | :--- |
| Refusal correctness | 80 | 97.5% | 0.86 |
| Faithfulness | 80 | 98.8% | 0.93 |
| Citation correctness | 47 | 91.5% | 0.80 |
| Answer correctness | 50 | 92.0% | 0.56 |
| **Pooled** | **257** | **95.7%** | **0.82 [0.68, 0.94]** |

The first calibration round, on an earlier run, came out at κ ≈ 0. I failed only 0 to 5 answers per criterion, so a handful of disagreements wiped out the score, and one case was labelled inconsistently by both me and the judge: an answer that says "the documents don't cover this" and then answers from general knowledge anyway. Settling how to label that case and relabelling a fresh run brought pooled κ to 0.82, with the judge prompts unchanged. Answer correctness is still below target, on a small sample with 5 failures each side, so it is the next judge prompt to tighten.

### Running the evals

In `apps/api`, with the local stack running. The eval refuses to run against a hosted database or file storage.

- `uv run python -m evals.chat <model>` indexes the ten documents, asks all the questions and prints the scores. Unchanged documents are skipped. It needs the model's key, `VOYAGE_API_KEY` and `OPENROUTER_API_KEY`, and stops at $2.00.
- `--retrieval-only` stops after search, with no answers and no judge. The chat model still rewrites each question, so it needs its key, but not `OPENROUTER_API_KEY`.
- `uv run python -m evals.chat.rescore <file>` scores a saved run again after the labels change, without calling a model. It takes `--compare <file>` too.
- `uv run python -m evals.chat qwen3:4b` does the same for free, with local models for search, answers and judging. It shows that the eval works, not how good the app is. It needs `ollama pull` for `qwen3:4b`, `qwen3:0.6b` and `qwen3-embedding:0.6b`.
- `--parser rapidocr` reads the files with OCR, and `--parser docling` reads them with Docling, which downloads its models on first use. Both need `uv sync --group parsers` first. The default is `pdfium`.
- `--questions <id> <id>` asks only some questions, `--compare <file>` lists what changed since an earlier run, `--resume <file>` finishes a stopped run, and `--reindex` indexes unchanged documents again. Results are saved in `evals/data/results/chat/`. With Langfuse keys set, each question is also sent to the local Langfuse as a trace with its scores, and the eval stops before spending anything if that Langfuse isn't running. `TRACING_ENABLED=false` runs it without traces.
- `uv run python -m evals.intent <model> [limit] --user <id>` checks how chat reads 42 messages that do or don't ask for a quiz: quiz, answer, pages and topic (stops at $0.25).

## Cost & latency

Per answer, from the earlier eval's run on 2026-12-10 (136 questions, the model call only; retrieval adds a query-writing call, two searches and a rerank in front).

| | GPT-6 Luna | Claude Haiku 5.5 |
| :--- | :--- | :--- |
| Cost per 1,000 answers | $0.24 | $0.53 |
| Time to first token, p50 / p95 | 0.33 s / 0.51 s | 0.55 s / 0.97 s |
| Full answer, p50 / p95 | 0.97 s / 1.66 s | 2.87 s / 4.15 s |
| Tokens in / out, mean | 1,892 / 107 | 2,812 / 499 |

GPT-6.2 Sol and Claude Sonnet 5.5 are not measured. At their list price ($2 in / $10 out per million tokens, 20× Haiku) and with thinking on, they are estimated at roughly $10–25 per 1,000 answers.

What keeps it cheap and safe to put online:

- **Fixed evidence budget:** 5 passages, 6,000 characters, so the prompt never grows with the library.
- **Cheap reranker on a wide shortlist:** up to 50 fused candidates go to `rerank-3-lite` rather than sending more passages to the LLM.
- **Spending caps:** a daily chat cap per user, and global daily caps on embedding and reranking, checked before every call. Past the chat cap, chat refuses with a readable message; past the rerank cap, it falls back to the fused order.
- **Rate limits per user** on chat, uploads and indexing retries.
- **Silent fallbacks are logged and traced**, so a degraded answer shows up in Langfuse rather than passing unnoticed.

## Run it

You need Docker, uv, a Neon project with Neon Auth enabled, a Cloudflare R2 bucket, and OpenAI, Anthropic and Voyage API keys.

```powershell
git clone https://github.com/iilou/tutormonkey.git
cd tutormonkey
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
cd apps/api
uv run python -m migrate
cd ../..
docker compose up --build
```

Then open http://localhost:3000.

- Fill both `.env` files with your Neon, Neon Auth, R2 and model keys. Set `GLOBAL_DAILY_LIMIT_USD` above 0, or paid models stay hidden.
- Fill the `.env` files before running `migrate`: it applies the SQL in `db/migrations` to `DATABASE_URL`. Set up the R2 bucket's CORS and the Neon Auth trusted domain as in [docs/deploy.md](docs/deploy.md).
- Compose uses Voyage for embeddings and reranking; local Ollama models are only for development outside Docker.
- Compose runs one local indexing worker instead of the production SQS and Lambda setup. Don't run a second one against the same database.

Deploying: [docs/deploy.md](docs/deploy.md).

### Develop locally

Development can run on its own database, sign-in and file storage, separate from the hosted ones. Model calls still use your API keys.

Create `apps/api/.env.local`:

```
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/tutormonkey
NEON_AUTH_BASE_URL=http://127.0.0.1:4000/neondb/auth
R2_ENDPOINT_URL=http://127.0.0.1:8333
R2_ACCESS_KEY_ID=local
R2_SECRET_ACCESS_KEY=local-only-secret
R2_BUCKET_NAME=tutormonkey-local
LANGFUSE_BASE_URL=http://localhost:3100
LANGFUSE_PUBLIC_KEY=pk-lf-local
LANGFUSE_SECRET_KEY=sk-lf-local
```

Create `apps/web/.env.development.local`, with a test login of your choice:

```
NEON_AUTH_BASE_URL=http://127.0.0.1:4000/neondb/auth
NEON_AUTH_COOKIE_SECRET=at-least-32-random-characters
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/tutormonkey
DATABASE_HTTP_URL=http://127.0.0.1:4444/sql
LOCAL_TEST_USERNAME=tester
LOCAL_TEST_EMAIL=tester@tutormonkey.test
LOCAL_TEST_PASSWORD=
```

Start the containers, then copy one hosted account into them once. The copy only reads from the hosted side, and refuses to run again without `--replace`, which erases the local database first.

```powershell
docker compose -f infra/local/compose.yml up -d
cd apps/api
uv run python -m sync_local <username>
```

Then, and after every restart, start everything with one command from the repo root:

```powershell
node infra/local/start.mjs
```

It starts Docker Desktop, the containers, a local Langfuse, local auth, the API, the worker and the web app, and skips whatever is already running. Its worker reads files with [Docling](#parser-choice-2026-12-31), so the first start installs the `parsers` dependency group and the first upload downloads Docling's models. To use another parser, set `PDF_PARSER` and `SLIDES_PARSER` in the shell before starting. All logs, including emailed sign-in codes, appear in that terminal. Ctrl+C stops what it started, except the containers.

Local traces are at `http://localhost:3100`: sign in with `local@tutormonkey.test` and `local-langfuse`. The first start downloads about 1 GB, and Langfuse uses 1.5 to 3 GB of memory.

## What I'd do next

1. **Questions from real students.** All 110 questions were written by AI, and the same ones are used to improve the app and to score it. Next I'd collect real questions students ask about their course material and keep them aside as a fair test.
2. **Evals for the quiz, then a quiz for each course.** The quiz works on one document today. An eval for spotting quiz requests is written, but nothing yet measures whether its answers are supported by the pages they cite, or whether its marking agrees with a person's. After that I'd extend it to a whole course and have it return to weak topics.

Known limitations:

- **The eval questions are written by AI** (see 1), so real students may get worse results than the eval shows.
- **No figure descriptions in production.** The indexing Lambda has no chat provider key, so figures there keep only their number and caption.
- **No OCR in production.** Scanned PDFs have no text layer, so indexing rejects them with a readable error, and pictures on slides aren't read. The local stack reads them with Docling, the [chosen parser](#parser-choice-2026-12-31), which goes live with the move to Google Cloud. Lecture handouts are often scanned, so this is the most common gap for students.
