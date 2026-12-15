# TutorMonkey architecture

TutorMonkey is a private document reader. Users upload PDFs, PowerPoint decks and text files, read them in the browser, and chat with an AI that sees the passage they are reading and can search their whole library. Built for a small private beta.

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

## 2. Backend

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
    courses/           create, rename, delete, set a course's documents
    profile/           username, profile picture (R2 under avatars/<user_id>/)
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
    A->>A: Check it is a readable PDF, PowerPoint deck or UTF-8 text
    A->>D: upload_status = available, index_status = queued
    W->>D: Claim oldest queued document
    W->>R: Read file
    W->>W: Chunk text, embed in batches
    W->>D: Replace chunks, index_status = ready
```

- A failure sets `index_status = failed` with a readable `index_error`, and the user can retry.
- On start-up the worker re-queues anything left in `processing`, so run exactly one worker.
- Text locations are counted in JavaScript string positions, so the browser can jump straight to them.
- A PowerPoint deck (`.pptx` only) is stored as uploaded and rendered in the browser by `@aiden0z/pptx-renderer`. Each slide is one passage: its text, then its speaker notes. Locations are `{kind: "slide", slide: n}`, counted from 1 in presentation order, hidden slides included. A deck with no text indexes to zero chunks and is still `ready`.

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

A document can be in any number of courses. Deleting a document removes it from every course. Deleting a course removes only the course; its documents stay in the library.

## 6. Frontend

```
apps/web/src/
  app/                 routes; documents/[documentId]/_components composes reader + chat + annotations
  components/          shared UI, layouts, error fallback
  config/              env.ts, paths.ts
  features/            annotations, auth, chat, courses, library, profile, reader
    <feature>/api/     one file per API call: fetcher + query options + hook
  lib/                 api-client.ts, react-query.ts, supabase, auth
  types/api.ts         API shapes
  testing/             Vitest + MSW setup
```

ESLint stops features from importing each other, and stops shared code from importing features.

### Rendering: server, client, static

`pnpm build` marks each route `ƒ` (rendered on each request) or `○` (prerendered at build). Every page reads the Supabase session cookie, so every real page is `ƒ`. Server components render HTML and never ship JavaScript; client components (`"use client"`) hydrate and fetch API data with React Query. A component imported by a client component is client too.

```
proxy.ts                               refreshes the session cookie before every page route below
app/layout.tsx                         server  html, font, skip link
└── AppProvider                        client  error boundary, React Query, theme
    ├── (site)/layout                  server  SiteHeader, ProfileLink when signed in
    │   ├── NavLink, ThemeToggle       client
    │   ├── ƒ /                        server  session picks "Sign in" or "Open your library"
    │   ├── ƒ /sign-in                 server  redirects if signed in, reads ?error
    │   │   ├── SignInForm             client
    │   │   └── AuthSubmitButton       client  Google sign-in server action
    │   ├── ƒ /sign-up                 server  redirects if signed in
    │   │   ├── SignUpForm             client
    │   │   └── AuthSubmitButton       client  Google sign-in server action
    │   ├── ƒ /forgot-password         server  reads ?error
    │   │   └── ForgotPasswordForm     client
    │   └── ƒ /reset-password          server  requireSignedIn
    │       └── ResetPasswordForm      client
    ├── (app)/layout                   server  requireSignedIn, sidebar
    │   ├── NavLink, ThemeToggle       client
    │   ├── AuthSubmitButton           client  sign-out server action
    │   ├── ProfileLink                client
    │   ├── ƒ /library                 server  heading only
    │   │   ├── UploadForm             client
    │   │   └── DocumentList           client
    │   └── ƒ /profile                 server  reads the signed-in email
    │       ├── AvatarEditor           client  saves on its own
    │       └── ProfileForm            client  one Save: username via API, email and password via Supabase server actions
    ├── ƒ /documents/[documentId]      server  requireSignedIn, reads source location and conversation from the URL
    │   └── ReaderWorkspace            client  everything below runs in the browser
    │       ├── ReaderHeader
    │       └── DocumentWorkspace
    │           ├── IndexStatus
    │           ├── DocumentReader     PdfReader, SlideReader or TextReader
    │           └── DocumentSidePanel  ChatPanel, SaveAnnotationButton, AnnotationsList
    ├── ○ /dev/primitives              static  primitive gallery; notFound() in production builds
    └── ○ /_not-found                  static  SiteLayout
ƒ /auth/callback                       route handler: exchanges the OAuth or email link code, then redirects
```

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
        text avatar_key
    }
```

The schema lives in `supabase/migrations/`. A conversation is the user's and can be used from any document. Each passage in `messages.reader_context` carries the `document_id` it was selected in, and a reply can be saved as an annotation once per document; only passages from that document become its `sources`. Each `citations` row belongs to exactly one message or one annotation; saving an annotation copies its message's rows so they outlive the conversation. `profiles` gets one row per `auth.users` row from a trigger; `username` is lowercase and null for Google-only users until they set one on `/profile`. `avatar_key` points at the profile picture in R2; the API returns a signed URL valid for an hour. Only the service role and the API's database user can read it. Email and password changes go through Supabase Auth from Next.js server actions, not FastAPI.

## 8. Tracing

`core/tracing.py` builds the one Langfuse client per process (`start_tracing()`, called from the app lifespan and the eval commands). It sends traces to Langfuse Cloud when `TRACING_ENABLED` is true and `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set; otherwise it registers a disabled client so `@observe` stays silent.

Each tree below is one trace: the name, its observation type, and what it records. Model calls are traced inside `stream_chat`, `rerank_documents`, `embed_query`, `embed_documents` and `judge_answer` in `core/ai/*/base.py`, so features never trace model calls themselves. A chat generation records model, prompt version, input and output tokens, cost, time to first token and output tokens per second.

### Chat message

`stream_reply` in `features/chat/service.py`, one trace per reply.

```
chat-reply                  span        user = user ID, session = conversation ID
│                                       input: question; output: reply, model, status, prompt_version, message_id
├── rewrite                 generation  prompt rewrite-v2, the chat's own model
├── retrieve                retriever   input: query, strategy hybrid_rerank, limit 5; output: final passages
│   ├── keyword-search      retriever   BM25 over tsvector, 25 ranked chunk IDs, titles, locations, scores
│   ├── embed-query         embedding   model, tokens, cost
│   ├── vector-search       retriever   pgvector, 25 ranked chunks, same fields
│   └── rerank              generation  Voyage rerank-3-lite or local qwen3:0.6b, tokens and scores
├── chat                    generation  prompt chat-v2; WARNING if stopped or cut off, ERROR if the provider failed
└── save-reply              span        output: status
```

### Indexing document

`process_document` in `features/indexing/worker.py`, one trace per document the worker claims.

```
index-document              span        user = document owner
│                                       input: document ID, title, file type; output: chunks, tokens
│                                       ERROR with the readable message if indexing failed
├── read-file               span        output: bytes
├── chunk-file              span        output: chunks
└── embed-documents         embedding   one per batch of 128 chunks: model, tokens, cost
```

### Eval retrieval

`python -m evals.retrieval --trace`. Without `--trace` the same runner uses local items and a disabled client, so the eval and gate never need Langfuse.

```
dataset <golden file name>              the golden JSONL copied to Langfuse first (git stays the source of truth)
└── experiment run <run id>_<strategy>  one per strategy; metadata: split, golden file, embedding and reranker model
    └── experiment-item-run             one trace per question, environment sdk-experiment, linked to its dataset item
        ├── experiment-item-task        span, input: question
        │   └── retrieve                the chat subtree for that strategy, searching the question as written (no rewrite)
        └── scores                      hit@5, mrr, precision@5, ndcg@5
```

Eval traces have no trace name: `run_experiment` names the root span but never sets `langfuse.trace.name`, and only `propagate_attributes(trace_name=...)` does, as chat and indexing do. Filter them by environment `sdk-experiment` or by experiment run.

### Eval generation

`python -m evals.generation --trace`, sharing `run_items` in `evals/common/experiment.py` with the retrieval eval. Evidence is retrieved once, so every generator answers from the same passages.

```
generation-evidence                      span, its own trace, no trace name
└── retrieve                             one per question, hybrid_rerank, same subtree as chat

dataset <golden file name>
└── experiment run <run id>_<generator>  one per generator
    └── experiment-item-run              one trace per question, no trace name, linked to its dataset item
        ├── experiment-item-task         span, input: question
        │   ├── chat                     generation, no history or reader context; one per attempt, up to 3
        │   └── judge-<criterion>        generation, one per criterion judged; skipped with --no-judge
        └── scores                       BOOLEAN checks: cited or cited_when_unanswerable, cut_off
                                         BOOLEAN verdicts: refusal_correctness, faithfulness, citation_correctness,
                                         answer_correctness, with the judge's justification as comment
```

The answers file keeps each trace ID. `python -m evals.judge --answers <file> --trace` judges those answers again and adds to the same trace:

```
experiment-item-run                      existing trace
└── judge-answer                         span
    └── judge-<criterion>                generation
    scores                               same names and IDs, so new verdicts replace old ones
```

### Rules

- Silent fallbacks call `tracing.record_fallback`, which adds a WARNING event (`rewrite-fallback`, `keyword-search-fallback`, `dense-search-fallback`, `rerank-fallback`) with the reason, next to the log line. Budget checks (`spent_today`) aren't traced.
- Embedding calls use `start_as_current_observation(as_type="embedding")`, because `update_current_generation` would retype the span.
- `stream_reply` is an `@observe`d generator. Starlette steps through it in a thread pool, and Langfuse's generator wrapper runs every step in the context it captured, so children nest correctly.
- Tracing fails open: export runs in a background thread, and a failed export is logged by the SDK. If Langfuse is down, chat works as before.
- **Data:** traces hold full prompts, retrieved passages and answers, so users' document text goes to Langfuse, a third-party processor. A privacy policy that says so is required before the beta (open).