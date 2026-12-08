# TutorMonkey architecture

TutorMonkey is a private document reader. Users upload PDFs and text files, read them in the browser, and chat with an AI that sees the passage they are reading and can search their whole library. Built for a small private beta.

## 1. System overview

```mermaid
flowchart TB
    browser["Browser<br/>Next.js pages + React Query"]
    next["Next.js server<br/>Sign-in, session check, page shells"]
    api["FastAPI<br/>All app logic and authorization"]
    worker["Indexing worker<br/>python -m app.features.indexing.worker"]
    auth["Supabase Auth<br/>Google and email/password sign-in, JWT signing"]
    db[("PostgreSQL + pgvector")]
    r2[("Private Cloudflare R2")]
    ai["AI adapters<br/>OpenAI, Anthropic, Voyage<br/>Ollama in development"]

    browser -->|"Pages"| next
    browser -->|"JSON and SSE with bearer token"| api
    browser <-->|"Signed upload and download URLs"| r2
    next <-->|"OAuth and session cookies"| auth
    api -->|"Verify JWT with JWKS"| auth
    api --> db
    api --> r2
    api --> ai
    worker -->|"Poll queued documents"| db
    worker --> r2
    worker --> ai
```

- The browser talks to FastAPI directly, with the Supabase access token as a bearer token.
- Next.js only handles sign-in and checks the session before rendering a page.
- Sign-in is Google or email/password; sign-up asks for a username, email and password. Login accepts a username or an email: a server action turns a username into an email with `public.email_for_username`, which only the service role can call, so Next.js holds `SUPABASE_SECRET_KEY` (server-only, `src/config/server-env.ts`). The browser never sees another user's email.
- Email confirmation is on. Supabase links a Google sign-in to an existing account with the same verified email; confirmation stops someone pre-registering a victim's email with their own password. Forgot password sends a recovery link through `/auth/callback?next=/reset-password`.
- Supabase's built-in mailer only reaches project team addresses and is rate-limited. Set up custom SMTP before inviting users, or confirmation and reset emails won't arrive. An unconfirmed sign-up keeps its username until the user is deleted.
- PostgreSQL is the only queue: the worker picks up documents whose `index_status` is `queued` (`FOR UPDATE SKIP LOCKED`). There is no Redis.

## 2. Backend: vertical slices

```
apps/api/app/
  main.py              app, CORS, routers
  core/                shared plumbing; never imports a feature
    config.py          settings from environment variables
    db.py              engine and session dependency
    auth.py            Supabase JWT check -> CurrentUserId
    models.py          every table
    schemas.py         Location and Citation shapes used by several features
    storage.py         R2 signed URLs, read, delete
    usage.py           ai_usage rows and daily spend totals
    tracing.py         builds the one Langfuse client @observe uses
    ai/                adapters: chat/ (base + openai/anthropic/ollama), embeddings/ (base + voyage/ollama), rerankers/ (base + voyage/ollama)
  features/
    documents/         upload, check file, read URL, reading position, delete
    indexing/          chunking + worker (no HTTP routes)
    conversations/     list, create, rename, delete, list messages
    chat/              model list, library search, prompt, streaming reply
    annotations/       save a reply, list, delete
```

Rules: a feature may read any table, but never imports another feature. Services are plain functions. All LLM and embedding calls go through `core/ai`. Ollama is only offered when `ENVIRONMENT` is not `production`; `EMBEDDING_PROVIDER` and `RERANK_PROVIDER` choose `voyage` (default) or `ollama`.

## 3. Upload and indexing

```mermaid
sequenceDiagram
    actor B as Browser
    participant A as FastAPI
    participant D as PostgreSQL
    participant R as R2
    participant W as Worker

    B->>A: POST /documents/uploads
    A->>D: Insert pending document
    A-->>B: Signed PUT URL
    B->>R: PUT file
    B->>A: POST /documents/{id}/complete
    A->>R: Read file
    A->>A: Check it is a readable PDF or UTF-8 text
    A->>D: upload_status = available, index_status = queued
    W->>D: Claim oldest queued document
    W->>R: Read file
    W->>W: Chunk text, embed in batches
    W->>D: Replace chunks, index_status = ready
```

- A failure sets `index_status = failed` with a readable `index_error`, and the user can retry.
- On start-up the worker re-queues anything left in `processing`, so run exactly one worker.
- Text locations are counted in JavaScript string positions, so the browser can jump straight to them.

## 4. Chat

```mermaid
sequenceDiagram
    actor B as Browser
    participant A as FastAPI
    participant D as PostgreSQL
    participant M as Model provider

    B->>A: POST /conversations/{id}/messages/stream
    A->>D: Check ownership and today's spend
    A->>D: Save the question
    A->>M: Rewrite question into a standalone search query (the chat's own model)
    A->>D: Keyword search (tsvector) and dense search (pgvector), fused with RRF
    A->>M: Rerank every fused candidate (Voyage rerank-3-lite, or local qwen3:0.6b as a yes/no judge)
    A->>M: Stream the prompt
    loop text
        M-->>A: delta
        A-->>B: SSE delta
    end
    A->>D: Save reply with citations and one ai_usage row
    A-->>B: SSE done
```

- The reply is saved once, at the end. If the reader stops, the partial reply is saved as `stopped`. If the provider fails, it is saved as `failed`.
- Before searching, the model chosen for the chat turns the question, recent turns and selected text into one standalone query. If it fails or is unavailable, the original question is searched.
- Retrieval lives in `features/chat/retrieval.py` with five strategies: `bm25` (BM25 over the Postgres full-text vectors, with word rarity counted per user), `dense`, `hybrid` (reciprocal rank fusion of both), `dense_rerank` and `hybrid_rerank`. Chat always uses `hybrid_rerank`: keyword and dense search return 25 passages each, every fused candidate is reranked, and the top 5 are sent (5 chunks fit the 6,000-character evidence budget). The other strategies are kept for eval experiments. If dense search fails, hybrid uses keyword results alone. If reranking fails or hits `RERANK_DAILY_LIMIT_USD`, the fused order is used.
- Silent fallbacks (rewrite, rerank, a failed retriever) log a warning.
- Every chat reply is traced to Langfuse (see section 8).
- Each assistant message stores `prompt_version` (`CHAT_PROMPT_VERSION` in `features/chat/prompt.py`). Bump it when the prompt changes.
- The model cites library passages as `[[S1]]`. Citations for the IDs it actually used are saved as rows in `citations`, linked to the message.
- Each document has a `title` and a `display_name`. `title` is the uploaded file name and never changes; the upload file check reads it and the eval golden labels match on it. `display_name` starts as the title and is what the reader renames on the library page. Everything shown to people uses `display_name`: the library, the reader header, the evidence sent to the model and citations. Citations store only the document ID, so old replies show the current name.
- Chat, starting an upload and retrying indexing are rate limited per user (`CHAT_REQUESTS_PER_MINUTE`, `UPLOADS_PER_HOUR`, `INDEX_RETRIES_PER_HOUR`) in `core/rate_limit.py`. The counts live in the API process's memory: they reset on restart and each API instance counts on its own.
- A chat reply holds a database connection only while it searches and while it saves, not while the model streams.
- The spending cap compares today's chat `ai_usage` total for the user with `CHAT_DAILY_LIMIT_USD`. Embedding spend is capped globally by `EMBEDDING_DAILY_LIMIT_USD`. Local models are free and uncapped.

## 5. Deletion

Deleting a document removes the R2 file, then the row. Its annotations and chunks cascade. Conversations belong to the user, not a document, so they and their messages are kept. Replies and annotations in other documents that cited it are kept. Their `citations` rows get a null `document_id`, and the API returns them with `available: false` so the UI shows "Deleted document".

## 6. Frontend

```
apps/web/src/
  app/                 routes; documents/[documentId]/_components composes reader + chat + annotations
  components/          shared UI, layouts, error fallback
  config/              env.ts, paths.ts
  features/            annotations, auth, chat, library, reader
    <feature>/api/     one file per API call: fetcher + query options + hook
  lib/                 api-client.ts, react-query.ts, supabase, auth
  types/api.ts         API shapes
  testing/             Vitest + MSW setup
```

ESLint stops features from importing each other, and stops shared code from importing features.

## 7. Data model

```mermaid
erDiagram
    DOCUMENTS ||--o{ CHUNKS : "split into"
    CONVERSATIONS ||--o{ MESSAGES : contains
    DOCUMENTS ||--o{ ANNOTATIONS : has
    MESSAGES |o--o{ ANNOTATIONS : "saved as"
    MESSAGES ||--o{ CITATIONS : cites
    ANNOTATIONS ||--o{ CITATIONS : cites
    DOCUMENTS |o--o{ CITATIONS : "cited by"

    DOCUMENTS {
        uuid id PK
        uuid user_id
        text title
        text display_name
        text upload_status
        text index_status
        text index_error
        jsonb reading_position
    }
    CHUNKS {
        uuid document_id FK
        int chunk_index
        vector embedding
        text embedding_model
        jsonb location
    }
    CONVERSATIONS {
        uuid id PK
        uuid user_id
        text title
    }
    MESSAGES {
        uuid conversation_id FK
        text role
        text status
        text prompt_version
        jsonb reader_context
    }
    ANNOTATIONS {
        uuid document_id FK
        uuid message_id FK
        jsonb sources
    }
    CITATIONS {
        uuid message_id FK
        uuid annotation_id FK
        uuid document_id FK
        int position
        text source_id
        jsonb location
    }
    AI_USAGE {
        uuid user_id
        text kind
        numeric cost
    }
    PROFILES {
        uuid user_id PK
        text username
    }
```

The schema lives in `supabase/migrations/`. A conversation is the user's and can be used from any document. Each passage in `messages.reader_context` carries the `document_id` it was selected in, and a reply can be saved as an annotation once per document; only passages from that document become its `sources`. Each `citations` row belongs to exactly one message or one annotation; saving an annotation copies its message's rows so they outlive the conversation. `profiles` gets one row per `auth.users` row from a trigger; `username` is lowercase and null for Google-only users. Only the service role can read it.

## 8. Tracing

`core/tracing.py` builds the one Langfuse client per process (`start_tracing()`, called from the app lifespan and the eval commands). It sends traces to Langfuse Cloud when `TRACING_ENABLED` is true and `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set; otherwise it registers a disabled client so `@observe` stays silent.

- One trace per chat reply: `chat-reply` (user ID, conversation as session) → `rewrite` generation → `retrieve` (→ `keyword-search`, `embed-query`, `vector-search`, `rerank`) → `chat` generation → `save-reply`. Generations carry model, tokens, cost, time to first token, output tokens per second and the prompt version. The two searches output their ranked chunk IDs, titles, locations and scores.
- One trace per indexed document: `index-document` (user ID; input holds document ID, title and file type) → `read-file`, `chunk-file`, `embed-documents` per batch.
- Code is traced with Langfuse's `@observe` and `get_client().update_current_*`. Model calls go through `stream_chat`, `rerank_documents`, `embed_query` and `embed_documents` in `core/ai/*/base.py`, so features don't trace model calls themselves. The embedding calls use `start_as_current_observation(as_type="embedding")` because `update_current_generation` would retype the span. Budget checks (`spent_today`) aren't traced.
- Silent fallbacks (rewrite, dense search, keyword search, rerank) call `tracing.record_fallback`, which adds a WARNING event such as `rerank-fallback` with the reason, next to the existing log line.
- The retrieval eval with `--trace` first copies the golden JSONL to a Langfuse dataset named after the file (`evals/golden/langfuse_sync.py`; git stays the source of truth). It then records each strategy as an experiment run on that dataset through the SDK's `run_experiment`. Each question is an `experiment-item-run` trace in the `sdk-experiment` environment, linked to its dataset item, with hit@5, MRR, precision@5 and nDCG@5 as scores. Without `--trace` the same runner works on local items with a disabled client, so the eval and gate never need Langfuse.
- The generation eval (`evals/generation/run.py`) shares that runner (`run_items` in `evals/common/experiment.py`). It retrieves every question once under a `generation-evidence` span, then records one experiment run per generator. Each item trace holds the `chat` generation and BOOLEAN check scores (`cited`, `cut_off`, `cited_when_unanswerable`). The local answers file keeps each trace ID, so a later judge can score the same traces.
- `stream_reply` is an `@observe`d generator. Starlette steps through it in a thread pool, and Langfuse's generator wrapper runs every step in the context it captured, so children nest correctly.
- Tracing fails open: export runs in a background thread, and a failed export is logged by the SDK. If Langfuse is down, chat works as before.
- **Data:** traces hold full prompts, retrieved passages and answers, so users' document text goes to Langfuse, a third-party processor. A privacy policy that says so is required before the beta (open).
