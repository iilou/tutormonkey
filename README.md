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
- **Observability:** every chat reply, indexing run and eval item is traced to Langfuse with tokens, cost and latency.

Full detail: [docs/architecture.md](docs/architecture.md).

## Results (evals)

Measured on the dev split of golden set v2: 136 questions (117 answerable, 19 unanswerable) over a frozen corpus of 8 computer-science PDFs ([`apps/api/evals/data/corpus/v2`](apps/api/evals/data/corpus/v2)). Numbers are means with 95% bootstrap confidence intervals.

### Retrieval: baseline vs shipped (2026-12-06)

Top 5 passages per question, scored on the 117 answerable questions. CI fails a pull request into `main` if the shipped strategy's Hit@5 falls below **0.70** or drops more than **0.05** from the committed baseline.

| Strategy | Hit@5 | MRR | nDCG@5 | Precision@5 |
| :--- | :--- | :--- | :--- | :--- |
| Keyword (BM25) | 0.761 [0.684, 0.838] | 0.494 | 0.460 | 0.207 |
| Dense (baseline) | 0.906 [0.855, 0.957] | 0.699 | 0.631 | 0.265 |
| Hybrid (BM25 + dense, RRF) | 0.889 [0.829, 0.940] | 0.642 | 0.598 | 0.260 |
| Dense + rerank | 0.974 [0.940, 1.000] | 0.828 | 0.754 | 0.308 |
| **Hybrid + rerank (shipped)** | **0.983 [0.957, 1.000]** | **0.835** | **0.767** | **0.315** |

Reranking adds the most: it lifts MRR from 0.64 to 0.84 over plain hybrid search. Hybrid alone is slightly worse than dense alone, so fusion only pays off once a reranker sorts the wider shortlist. Hit@5 and MRR count only passages that answer the question; Precision@5 also counts partly relevant ones; nDCG@5 weights by relevance grade.

### Generation: Claude Haiku 5.5 vs GPT-6 Luna (2026-12-10)

Both models answer every question from the same five passages (hybrid + rerank), through the app's real prompt (`chat-v2`). One judge from a third model family, DeepSeek V4 Flash 0731, grades every answer from both, so its biases fall on both equally. Each criterion is a pass/fail verdict with a written reason.

| Metric | GPT-6 Luna | Claude Haiku 5.5 | Haiku − Luna |
| :--- | :--- | :--- | :--- |
| Refusal correctness | 94.9% | 98.5% | +3.7 pts [0.0, +7.4] |
| Faithfulness | 94.1% | **100%** | **+5.9 pts [+2.2, +10.3]** |
| Citation correctness | 89.7% | **96.5%** | **+7.0 pts [+0.9, +13.0]** |
| Answer correctness | 97.4% | 98.3% | +0.9 pts [−1.7, +4.3] |

Haiku stays inside the documents: Luna answered 6 of the 19 unanswerable questions from general knowledge instead of refusing, which accounts for most of its faithfulness gap. The two are level on answer correctness, and Luna is cheaper and faster (see [Cost & latency](#cost--latency)).

### Judge calibration

I hand-labelled 80 answers from the 2026-12-10 run in Langfuse and compared my labels with the judge's verdicts on the same answers. Target: Cohen's κ ≥ 0.6.

| Criterion | Labels | Agreement | Cohen's κ |
| :--- | :--- | :--- | :--- |
| Refusal correctness | 80 | 97.5% | 0.86 |
| Faithfulness | 80 | 98.8% | 0.93 |
| Citation correctness | 47 | 91.5% | 0.80 |
| Answer correctness | 50 | 92.0% | 0.56 |
| **Pooled** | **257** | **95.7%** | **0.82 [0.68, 0.94]** |

The first calibration round, on an earlier run, came out at κ ≈ 0. I failed only 0 to 5 answers per criterion, so a handful of disagreements wiped out the score, and one case was labelled inconsistently by both me and the judge: an answer that says "the documents don't cover this" and then answers from general knowledge anyway. Settling how to label that case and relabelling a fresh run brought pooled κ to 0.82, with the judge prompts unchanged. Answer correctness is still below target, on a small sample with 5 failures each side, so it is the next judge prompt to tighten. Human labels and judge scores sit side by side in Langfuse, where score analytics computes this agreement.

### Running the evals

In `apps/api`, with the corpus indexed under an eval user. Both commands upload the golden set and every scored item to Langfuse:

- `uv run python -m evals.retrieval --user <id>` scores every retrieval strategy; `uv run pytest evals/retrieval/test_gate.py` checks the result against the baseline.
- `uv run python -m evals.generation <model> [limit] --user <id>` answers the dev split with one model and judges every answer (needs the model's key and OPENROUTER_API_KEY for the judge; stops at $2.00). `--resume <progress file>` finishes a stopped run.
- `uv run python -m evals.intent <model> [limit] --user <id>` checks how chat reads 42 messages that do or don't ask for a quiz: quiz, answer, pages and topic (stops at $0.25).

## Cost & latency

Per answer, from the 2026-12-10 generation run (136 questions, the model call only; retrieval adds a query-writing call, two searches and a rerank in front).

| | GPT-6 Luna | Claude Haiku 5.5 |
| :--- | :--- | :--- |
| Cost per 1,000 answers | $0.24 | $0.53 |
| Time to first token, p50 / p95 | 0.33 s / 0.51 s | 0.55 s / 0.97 s |
| Full answer, p50 / p95 | 0.97 s / 1.66 s | 2.87 s / 4.15 s |
| Tokens in / out, mean | 1,892 / 107 | 2,812 / 499 |

GPT-6.2 Sol and Claude Sonnet 5.5 are not measured. At their list price ($2 in / $10 out per million tokens, 20× Haiku) and with thinking on, they are estimated at roughly $10–25 per 1,000 answers.

A full eval run costs about $0.25: $0.14 to generate 272 answers and $0.09 to judge them.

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

It starts Docker Desktop, the containers, local auth, the API, the worker and the web app, and skips whatever is already running. All logs, including emailed sign-in codes, appear in that terminal. Ctrl+C stops what it started, except the containers.

## What I'd do next

1. **A human-written golden set (v3).** All 136 dev questions were written by an LLM from the corpus, so they tend to reuse the documents' own wording, which flatters keyword and dense search alike. Next I'd collect real questions students ask about their course material, re-run both evals and the judge calibration on them, and see whether 0.98 Hit@5 holds.
2. **Evals for the quiz, then a quiz for each course.** The quiz works on one document today. An eval for spotting quiz requests is written, but nothing yet measures whether its answers are supported by the pages they cite, or whether its marking agrees with a person's. After that I'd extend it to a whole course and have it return to weak topics.

Known limitations:

- **The golden set is LLM-written** (see 1), so the eval numbers above are an upper bound until v3.
- **No OCR.** Scanned PDFs and image-only slides have no text layer, so indexing rejects them with a readable error. Lecture handouts are often scanned, so this is the most common gap for students.
