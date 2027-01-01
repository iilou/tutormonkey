# TutorMonkey — chat with your course material, with answers cited to the page

[live demo](#) _(coming soon)_ · [90-sec demo GIF](#demo) · [eval report](#results-evals)

## The problem

University students read lecture PDFs, slide decks and textbooks, then ask ChatGPT about them and get answers from general knowledge that may not match what their course teaches. TutorMonkey is a reader for your own course files with an AI chat that answers from those files first, with a link to the page or slide each claim came from. When they don't cover something, it tells you before answering from general knowledge. Ask in the chat and it also quizzes you on a document, a page range or a topic, right in the reply, and checks your answers against the same pages.

## Demo

> [!NOTE]
> **Demo GIF coming soon.** It will show the real flow in under 90 seconds: upload a lecture PDF, ask a question, get a cited answer, click the citation to jump to the page.

## Architecture

```mermaid
flowchart LR
    subgraph upload["Upload and indexing"]
        file["PDF or PowerPoint file"] -->|"signed URL"| r2[("Cloudflare R2")]
        r2 --> worker["Indexer on Cloud Run<br/>parse, chunk, embed (voyage-4-lite)"]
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

- **Backend:** FastAPI with one folder per feature. On Google Cloud, a Cloud Tasks queue calls a private indexer once per document. Locally, a worker polls Postgres with `FOR UPDATE SKIP LOCKED`.
- **Frontend:** Next.js and React Query. PDFs render with pdf.js, slide decks in the browser.
- **Auth and data:** Neon Auth, Neon Postgres with pgvector, private R2 storage. Every query is scoped to the signed-in user.
- **Observability:** every chat reply, indexing run and eval question is traced to Langfuse with tokens, cost and latency.

Full detail: [docs/architecture.md](docs/architecture.md).

## Results (evals)

**Method.** Each question goes through the same functions as in the app. Retrieval is scored without a model, by checking whether the top five passages hold the quotes or figures that answer the question. Answers are scored by a judge model, DeepSeek V4 Flash 0731, against a reference answer and the passages. I checked the judge against [80 answers I labelled by hand](docs/evals.md#can-the-judge-be-trusted).

**Questions.** 130 questions, written by AI in the way a student would ask them, about [ten chapters](apps/api/evals/data/documents) of a CC BY biology textbook. Three chapters are messy on purpose: a scan, a crooked scan and a three-column layout.

| Questions | Count | What makes them hard |
| :--- | :--- | :--- |
| Simple | 30 | One fact from one page |
| Memory | 30 | Only make sense with a turn from 1, 3, 5 or 10 turns ago |
| Diagram | 20 | The answer is only drawn in a figure |
| Multi-hop | 20 | Need two pages, half of them from two documents |
| Not covered | 20 | No document answers them, so the AI has to say so first, then answer |
| Partly covered | 10 | The documents answer only half of them |

### Retrieval

Run on 2026-12-31 on the 100 questions the files fully answer, with `voyage-4-lite` and `rerank-3-lite`. The strategies, on files read by Docling:

| Strategy | Hit@5 | MRR | nDCG@5 | Precision@5 |
| :--- | :--- | :--- | :--- | :--- |
| Keyword (BM25) | 0.77 | 0.76 | 0.74 | 0.28 |
| Dense | 0.88 | 0.85 | 0.85 | 0.32 |
| Hybrid (BM25 + dense) | 0.79 | 0.81 | 0.79 | 0.29 |
| Dense + rerank | 0.89 | 0.92 | 0.88 | 0.35 |
| **Hybrid + rerank (shipped)** | **0.90** | **0.92** | **0.88** | **0.35** |

The parsers, with hybrid + rerank:

| Parser | Hit@5 | MRR | nDCG@5 | Precision@5 |
| :--- | :--- | :--- | :--- | :--- |
| pdfium | 0.73 | 0.75 | 0.72 | 0.29 |
| **pdfium + RapidOCR (shipped)** | **0.92** | **0.92** | **0.89** | **0.36** |
| Docling | 0.90 | 0.92 | 0.88 | 0.35 |

- **Reranking helps most.** With it, adding keyword search to dense search makes no real difference on these questions.
- **OCR is the big step between parsers,** because pdfium can't read the two scans. The other two are within chance of each other, and [RapidOCR was picked](docs/evals.md#parsers) because it is much faster.
- **Precision stays low** because most questions need only one passage.
- **The weak spot is questions about something said 5 or 10 turns ago:** search finds the evidence for only 3 of 10.

### Generation

GPT-6 Luna, answering from hybrid + rerank passages of a second Docling run the same day (Hit@5 0.91):

| Metric | Passed |
| :--- | :--- |
| Answer correctness, fully covered questions | 94/100 (94%) |
| Gap disclosure, not covered | 17/20 (85%) |
| Gap disclosure, partly covered | 8/10 (80%) |
| Faithfulness | 128/130 (98%) |
| Citation correctness | 98/108 (91%) |

**Gap disclosure** means the reply says it couldn't find something in the files *before* it answers from general knowledge. All 30 replies said so, but some only after the answer. The rule is new and [not checked by hand yet](docs/evals.md#can-the-judge-be-trusted).

More detail and how to run them: [docs/evals.md](docs/evals.md).

## Cost & latency

GPT-6 Luna, from the same runs, with the answers from the second one:

| Per question | Cost per 1,000 | Time, p50 / p95 |
| :--- | :--- | :--- |
| Rewrite the question | $0.10 | not measured |
| Search and rerank | $0.15 | 0.32 s / 0.42 s |
| Answer, first token | | 0.42 s / 0.99 s |
| Answer, complete | $0.20 | 0.77 s / 1.45 s |

What keeps it cheap and safe to put online:

- **Fixed evidence budget:** 5 passages and 6,000 characters, however large the library is.
- **Cheap reranker:** it reads up to 50 candidates, so the chat model doesn't have to.
- **Spending caps:** daily, per user for chat, and global for embedding and reranking.
- **Rate limits per user** on chat, uploads and indexing retries.
- **Fallbacks are logged and traced,** so a degraded answer doesn't pass unnoticed.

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
- Compose runs one local indexing worker instead of the queue and indexer on Google Cloud. Don't run a second one against the same database.

Deploying: [docs/deploy.md](docs/deploy.md).

### Develop locally

Development runs on its own database, sign-in, file storage and Langfuse, all started by one command. Setup: [docs/local-development.md](docs/local-development.md).

## What I'd do next

1. **Questions from real students.** All 130 questions were written by AI, and the same ones are used to improve the app and to score it. Next I'd collect real questions students ask about their course material and keep them aside as a fair test.
2. **Evals for the quiz, then a quiz for each course.** The quiz works on one document today. An eval for spotting quiz requests is written, but nothing yet measures whether its answers are supported by the pages they cite, or whether its marking agrees with a person's. After that I'd extend it to a whole course and have it return to weak topics.

Known limitations:

- **The eval questions are written by AI** (see 1), so real students may get worse results than the eval shows.
- **No figure descriptions on the live site yet.** The old indexer there has no chat provider key, so figures keep only their number and caption until the move to Google Cloud.
- **No OCR in production.** Scanned PDFs have no text layer, so indexing rejects them with a readable error, and pictures on slides aren't read. The local stack reads them with RapidOCR, the [chosen parser](docs/evals.md#parsers), which goes live with the move to Google Cloud. Lecture handouts are often scanned, so this is the most common gap for students.
