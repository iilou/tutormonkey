# TutorMonkey architecture

TutorMonkey is a private document reader. Users upload PDFs and PowerPoint decks, read them in the browser, and chat with an AI that sees the passage they are reading and can search their whole library. Built for a small private beta.

The frontend architecture is designed around [bulletproof-react](https://github.com/alan2207/bulletproof-react) (section 3), and the backend around vertical slices (section 2).

## 1. System overview

```mermaid
flowchart TB
    browser["Browser<br/>Next.js pages + React Query"]
    next["Next.js server<br/>Sign-in, session check, page shells"]
    api["FastAPI<br/>All app logic and authorization"]
    queue[["Cloud Tasks queue<br/>one document at a time"]]
    worker["Indexer, private Cloud Run service<br/>dev: python -m app.features.indexing.worker"]
    auth["Neon Auth (Managed Better Auth)<br/>Google and email/password sign-in, JWT signing"]
    db[("Neon Postgres + pgvector")]
    r2[("Private Cloudflare R2")]
    ai["AI adapters<br/>OpenAI, Anthropic, Voyage<br/>Ollama in development"]

    browser -->|"Pages"| next
    browser -->|"JSON and SSE with bearer token"| api
    browser <-->|"Signed upload and download URLs"| r2
    next <-->|"/api/auth proxy, session cookies"| auth
    next -->|"Username lookup, sign-up profile"| db
    api -->|"Verify JWT with JWKS"| auth
    api --> db
    api --> r2
    api --> ai
    api -->|"Index job after commit"| queue
    queue -->|"One document per call"| worker
    worker -->|"Claim, chunks, status"| db
    worker --> r2
    worker --> ai
```

- **Browser → FastAPI:** direct calls with a Neon Auth JWT from `authClient.token()`, cached per user until shortly before it expires.
- **Next.js:** sign-in, session checks and page shells only.
- **Files:** go straight between the browser and R2 through signed URLs. A cover's URL stays the same for 30 minutes, so the browser can reuse the image.
- **Upload check:** the API opens a PDF with pdfium, the library that indexes it, so whatever pdfium can open is accepted. A damaged page is indexed as empty, and the reader shows an error in its place.
- **Deleting files:** the rows go first, in one commit, then the files. A file that can't be deleted is logged and stays in the bucket.
- **Auth:** Neon Auth handles Google and email/password sign-in, with users in the `neon_auth` schema. Next.js proxies it at `/api/auth`; FastAPI verifies the EdDSA JWT. Confirming a new account and resetting a password each use an emailed 6-digit code; Neon Auth sends the first one at sign-up. Changing the password signs out every other device. The email can't be changed.
- **Local development:** `infra/local/compose.yml` runs Postgres, a Neon HTTP proxy and S3-compatible storage, `infra/local/langfuse.yml` runs a separate Langfuse, and `infra/local/start.mjs` starts them with every app process. `apps/web/scripts/local-auth.mjs` stands in for Neon Auth with the same Better Auth library and `neon_auth` tables. `apps/api/sync_local.py` copies one hosted account down, without sessions, tokens or signing keys.
- **Profiles:** sign-up writes the profile with its username; the API creates a missing profile (Google sign-ins) on first use. `profiles.user_id` references `neon_auth.user`.
- **Indexing:** the API sets a document `queued` and adds its id to a Cloud Tasks queue, which calls `POST /index` on the indexer. If the queue can't be reached, the document fails at once and the student can retry. The indexer claims the document with one conditional update (`queued`, or `processing` with a timestamp over 5 minutes old) and counts the attempt in `index_attempts`, so a repeated call does nothing. While it works, a background thread refreshes the timestamp every minute. Bad files and missing credit fail at once; any other error puts the document back to `queued` and the queue calls again after a minute. Three failed or crashed attempts fail it with "Indexing failed repeatedly." After 25 minutes the indexer marks the document failed and exits. No transaction is open while a file is parsed, because Neon closes connections that idle in one for 5 minutes. In development, `python -m app.features.indexing.worker` polls Postgres instead, with the same attempts and timestamp but no time limit, and nothing is sent to a queue.
- **Traces on Cloud Run:** the CPU is paused between requests, so `SendTracesBeforeResponseEnds` (`core/tracing.py`) sends them before a response ends, waiting at most 2 seconds in the API and 30 in the indexer. Reads (`GET`) skip it. If the reader stops a reply early, its trace goes out with a later request.
- **Credit refill:** `pg_cron` runs `select public.refill_credits()` at 00:00 UTC (job `refill-credits`). On Neon this lives outside the migrations: the compute's `cron.database_name` is set to `neondb`, and `pg_cron` only fires while the compute is awake.

## 2. Backend

The backend is organised as vertical slices: each feature owns its routes, logic and schemas in one folder, on top of a small shared core.

```
apps/api/app/
  main.py              the API: app, CORS, routers
  indexer.py           the indexer service: app with only the indexing route
  core/                shared plumbing; never imports a feature
    config.py          settings from environment variables
    db.py              engine and session dependency
    auth.py            Neon Auth JWT check -> CurrentUserId
    models.py          every table
    schemas.py         Location and Citation shapes used by several features
    storage.py         R2 signed URLs, read, delete
    document_files.py  which files belong to a document, and deleting them
    rate_limit.py      per-user request limits
    usage.py           ai_usage rows; charges each cost to the user's credit
    model_calls.py     collects one model call and charges it, with an estimate when it fails partway
    credits.py         per-user credit checks, the global daily limit, find_credit_refusal for paid calls
    index_status.py    index statuses, the 5-minute stale window, attempt limit, queue_for_indexing, can_reindex
    queue.py           sends a document to the Cloud Tasks queue, or marks it failed
    file_types.py      every file type: extension, signature, location kind
    tracing.py         Langfuse client, and sending traces before a response ends
    figure_numbers.py  finds figure numbers in a question or caption and writes them one way
    search/            keyword and vector search, fusion and reranking over a user's chunks, and figure lookup by number
    ai/                adapters: chat/ (providers.py registers each provider), embeddings/, rerankers/, judges/; budget.py holds the evidence limit
  features/
    documents/         upload, file check, read URL, rename, delete
    indexing/          parsers/ (one file per library, listed in registry.py), chunking, descriptions (a model describes each figure), claims (status changes), attempts (the limit of three), heartbeat, deadline, the route the queue calls (only in indexer.py) and the dev worker
    bookmarks/         read, save and remove the one bookmark of a document
    conversations/     list, create, rename, delete, list messages ten at a time
    chat/              model list, search scope, understanding each message, prompt, streaming reply, retrying the newest reply, quiz requests
    quizzes/           fulfil a reply's quiz request, pick passages, write a question, check the answer, summary
    notes/             sections: write, save a reply, edit, move, delete, link pages; AI places and titles
    courses/           group documents into courses
    profile/           username and profile picture
    credits/           the signed-in user's chat and indexing credit
```

Inside a slice:

- `router.py`: HTTP routes
- `service.py`: the logic, as plain functions that take `db` and `user_id`
- `schemas.py`: request and response shapes
- Helpers only that feature needs, such as `chat/scope.py`

Rules:

- A feature can import `core`, never another feature. `core` never imports a feature.
- A feature can read any table. Duplicating a small query is fine.
- Every private query is scoped to the signed-in user.
- Every model call goes through `core/ai`.
- The chat endpoint gets its chat provider, embedder and reranker from the `get_chat_ai` dependency (`chat/ai.py`) and passes them down; tests override that dependency.
- Errors reach the web app as `{"detail": "..."}`, or as an `error` event once a reply is streaming. Chat and quizzes turn a failed model call into its message with `describe_failure` (`core/ai/chat/failures.py`), and share `CHAT_CREDIT_MESSAGES` (`core/credits.py`).
- The quiz endpoints get their chat provider from `get_quiz_ai` (`quizzes/ai.py`) the same way. Quiz calls ask for structured output through `ChatRequest.output_schema`, which each chat adapter maps to its own API.
- Behaviour that differs by file type lives in a dict keyed by `FileType` (`FILE_CHECKS`, `PARSERS`, `CHUNK_RULES`, `COVER_RENDERERS`, `SECTION_BUILDERS`), with `None` where a type has no such step. `tests/test_file_types.py` fails if a type is missing from one. A new type also needs a migration for the `documents_file_type_check` constraint and an entry in `apps/web/src/config/file-types.ts`.
- A parser takes a file and returns numbered pages of blocks, and chunking is shared by all of them ([ADR 0005](adr/0005-parsers-return-pages-of-blocks.md)). `PDF_PARSER` and `SLIDES_PARSER` choose one from `PARSERS`. The defaults are `pdfium` and `python-pptx`, which Docker Compose uses. The indexer on Cloud Run and the local stack (`infra/local/start.mjs`) use `pdfium-rapidocr` and `python-pptx-rapidocr`, [chosen with the eval](evals.md#parsers). A block is text, a table or a figure. Text is cut every 1,200 characters. A table gets its own chunks, split between rows with the header repeated. A figure is one chunk: number, caption, then description. Figures come last on their page, so they never change its text chunks. `evals/tests/test_parser_chunks.py` fails if a change alters the text chunks these two give for the eval documents.
- **Finding figures** (`parsers/figures.py`, `captions.py`) is shared by the PDF parsers. A stored picture covering 3% to 90% of the page gets the nearest line that starts like "Figure 9.13", below it first, then above. Pictures under one caption become one figure. A caption without a stored picture, as in a scan or a vector drawing, gets the space between it and the body text above. A page with no stored text gives no figures unless OCR read it, so a whole scanned page is never sent to a model. On a slide, every picture covering 3% or more is a figure, with the slide's text as its caption. Blank pictures are skipped.
- **Describing figures** (`indexing/descriptions.py`): the cheapest available chat model with `reads_images` gets the cropped picture and its caption, eight at a time, up to 300 per document ([ADR 0006](adr/0006-ocr-local-figure-crops-to-chat-provider.md)). It is charged to indexing credit. If a call fails or credit runs out, the figure keeps its number and caption and the document still becomes ready. Without a model, only captions are used. `get_indexing_ai` (`indexing/ai.py`) gives the embedder, image model and provider, and tests pass fakes instead.
- **Finding a figure by number** (`core/search/figures.py`): code reads the numbers from the question and the rewritten query, without a model call. The figure is looked up in the open document first, then in the chat's scope, and its chunk goes first among the five passages. If nothing matches, search runs as usual.
- `pdfium-rapidocr` and `python-pptx-rapidocr` add OCR that runs on our own machine. The first reads scanned PDF pages (`parsers/scans.py`): those with no stored text, and those where pictures cover at least 80% of the page and at most 150 characters are stored, such as a scanning app's stamp. If OCR finds less than twice the stored text on such a page, the stored text is kept. A PDF with more than 150 scanned pages fails before any is read, so that the rest finish within the indexer's 25 minutes. The second reads the visible part of every picture on a slide and puts its text before the speaker notes. RapidOCR is in the `parsers` dependency group (`uv sync --group parsers`), which the indexer image has and the API image leaves out. Its model files come inside the package, so `uv.lock` pins them. It runs on 4 threads, the indexer's CPU count: left alone it starts one per core of the machine, which made it half as fast in a container limited to 4. Tests use a fake OCR engine.
- `docling` reads PDFs and slides with Docling, also on our own machine. For PDFs it finds the layout, reading order, tables and captions, runs RapidOCR where there is no stored text, and leaves out page headers and footers. A paragraph over two pages is split where the page ends, so citations open the right page. It doesn't read pictures on slides, so those go through the same RapidOCR step as in `python-pptx-rapidocr`. Only the evals use it. It has its own dependency group, `docling`, as `docling-slim` with only the PDF, PowerPoint and OCR parts. Its layout and table models download from Hugging Face on first use: the layout model is pinned to a commit in `parsers/docling.py`, the table model to a tag by Docling itself. `docling-core` is a dev dependency, so the tests can load a saved Docling result without the models.

Why vertical slices:

- **Faster to work in.** Features are independent, so one can be built or changed without understanding or touching the others.
- **Changes stay local.** Most changes to a feature touch one folder.

Evals live beside the app in `apps/api/evals/`. `evals/documents/` makes the ten documents in `evals/data/documents/`, including two scans and a three-column file, from a CC BY textbook and its slides. It gives the same files every time. The book and slides themselves are not in the repo; `plan.py` pins their hashes. Sources, changes and figure credits are in `ATTRIBUTION.md` there. `evals/questions/` reads the 130 questions about them in `evals/data/questions/questions_v2.jsonl`. Each lists the facts its answer needs, with the quotes and figures that state each one, and supporting evidence that is related but not enough.

There are three evals. Results and what they mean are in [evals.md](evals.md).

**`python -m evals.retrieval <model>`** scores search, for one parser and all five strategies in `core/search/retrieval.py`:

- **Library:** the documents are indexed with `process_document` under an eval user in the local database, one per parser and embedding model. `--parser` picks the pair of parsers from `evals/shared/parsers.py`. Unchanged documents are skipped. Until one is indexed it is marked `failed`, so the dev worker never picks it up. Questions on a document that fails to index are not searched and count as misses.
- **Searching:** each question is rewritten once with `understand`. Every strategy then gets that query through `find_evidence`, with the course as its scope, so each one also gets the lookup by figure number. Both are the functions a chat reply uses.
- **Scores:** Hit@5, MRR, nDCG@5 and precision@5, from the evidence the five passages hold ([ADR 0008](adr/0008-evals-score-evidence-not-pages.md)). A passage holds a quote if it comes from the same page and has at least 80% of the quote's words in order, which copes with OCR errors and mixed columns (`evals/retrieval/matching.py`). It holds a figure if it is that figure's own passage. Evidence that no passage in the library holds is listed as unreadable. Questions with a gap are searched but not scored.
- **Labels can change later:** scores are worked out from the saved passages when a report prints, so `python -m evals.retrieval.rescore <file>` scores an old run with new labels without calling a model.

**`python -m evals.generation <model> <retrieval file>`** scores answers. It reads the passages that hybrid search with reranking found in a saved retrieval run, builds the prompt with `build_prompt`, and has a judge in `core/ai/judges/` check four things. Answer correctness covers the 100 questions the documents fully answer, and gap disclosure the 30 they don't: 20 not covered and 10 partly covered. Faithfulness and citations cover all of them. The versions of the judge's rules are saved with the run, and `--compare` warns when they differ. Every chat model and prompt version can so be compared on the same passages.

**`python -m evals.intent <model>`** checks how chat reads quiz requests.

The first two share these rules:

- **Models:** a local chat model makes the whole run local, with Ollama for search and judging. Any other model uses Voyage for search and the OpenRouter judge.
- **Limits:** they refuse a hosted database or file storage, stop at $2.00 and respect `GLOBAL_DAILY_LIMIT_USD`. If a provider or a search step fails, the question is tried three times and then the run stops, so an outage never looks like a bad score.
- **Results:** one JSON Lines file per run in `evals/data/results/`, not committed. Each question is saved as it is finished, so a stopped run can be resumed. It also holds times, cost and tokens per question.

## 3. Frontend

The frontend follows bulletproof-react's `apps/nextjs-app`: code flows one way, shared → features → app, and pages compose the features.

```
apps/web/src/
  app/                 routes; documents/[documentId]/_components composes reader + chat + quiz + notes
  components/          shared UI, layouts, error fallback
  hooks/               shared hooks
  config/              env.ts, paths.ts
  features/            auth, chat, courses, credits, library, notes, profile, quiz, reader
    <feature>/api/     one file per API call: fetcher + query options + hook
  lib/                 api-client.ts, react-query.ts, notifications.ts, neon-auth, auth-client, database, auth
  types/api.ts         API shapes
  testing/             Vitest + MSW setup
```

ESLint stops features from importing each other, and stops shared code from importing features.

`createQueryClient` in `lib/react-query.ts` sends every failed mutation to `lib/notifications.ts`, and `Notifications` in `AppProvider` shows it. A mutation whose form shows its own error sets `meta: { showsErrorInForm: true }`. Which error goes where: `docs/DESIGN.md`.

### Rendering: server, client, static

`pnpm build` marks each route `ƒ` (rendered on each request) or `○` (prerendered at build). Every page reads the Neon Auth session cookie, so every real page is `ƒ`. Server components render HTML and never ship JavaScript; client components (`"use client"`) hydrate and fetch API data with React Query. A component imported by a client component is client too.

```
proxy.ts                               refreshes the session cookie before every page route below
app/layout.tsx                         server  html, font, skip link
└── AppProvider                        client  error boundary, React Query, theme, notifications
    ├── ƒ (home) /                     server  no site header; session picks the sign-up form (one "Create account" link below 861px) or "Open your library"
    │   ├── GoogleSignInButton         client
    │   ├── StartSignUpForm            client  hands the email to SignUpForm in memory, never in the URL
    │   └── LectureScene               client  fixed images; the light follows the visitor's local hour, day on the server
    ├── (site)/layout                  server  SiteHeader; MainNav, CreditPill and ProfileMenu when signed in, only ThemeToggle otherwise
    │   ├── MainNav, ThemeToggle       client
    │   ├── ƒ /sign-in                 server  redirects if signed in, reads ?error
    │   │   └── SignInCard             client  SignInForm and GoogleSignInButton, or ConfirmEmailCard
    │   ├── ƒ /sign-up                 server  redirects if signed in
    │   │   └── SignUpCard             client  SignUpForm and GoogleSignInButton, then ConfirmEmailCard
    │   └── ƒ /forgot-password         server
    │       └── ForgotPasswordForm     client  emails a code, then ResetCodeForm
    ├── (app)/layout                   server  requireSignedIn, sidebar
    │   ├── MainNav                    client  Library and Courses
    │   ├── ProfileMenu                client  marked as current on /profile; sign-out server action
    │   ├── ProfileLink                client
    │   ├── ƒ /library                 server  heading only
    │   │   ├── UploadForm             client
    │   │   └── LibraryView            client  ShelfView, ListView (DocumentRow) or StacksView (CourseCard)
    │   ├── ƒ /courses                 server  heading only
    │   │   ├── NewCourseButton        client  names the course and picks its documents
    │   │   └── CourseList             client  CourseCard, the same card StacksView uses
    │   ├── ƒ /courses/[courseId]      server  reads the course ID
    │   │   └── CourseView             client  _components compose courses, library and reader sections
    │   │       ├── CourseDocuments    DocumentList (drag to reorder), SortableDocumentRow, UploadForm
    │   │       └── CourseAside        CourseName, CourseDescription, CourseSectionTabs
    │   └── ƒ /profile                 server  reads the signed-in email and whether the account has a password
    │       ├── ProfileForm            client  one Save: username via API, password via a Neon Auth server action; email is read-only
    │       │   └── AvatarEditor       client  saves on its own
    │       └── CreditsSection         client
    ├── ƒ /documents/[documentId]      server  requireSignedIn, reads source location, conversation and whether to open chat from the URL
    │   └── ReaderWorkspace            client  everything below runs in the browser
    │       ├── ReaderHeader           only while loading or when the document is missing
    │       └── DocumentWorkspace      inside ReaderPositionProvider, which holds the page and passage being read
    │           ├── ReadingFrame       holds ReaderHeader with IndexStatus, hidden on touch screens while scrolling down; everything below sits inside it
    │           ├── DocumentReader     PdfReader, SlideReader or TextReader
    │           ├── NotesOverReader    NotesPanel in a floating window (Faded, Solid) or covering the reader (Full)
    │           └── DocumentSidePanel  DocumentChat, SaveNoteButton, and NotesPanel in the Panel view
    │               └── DocumentChat   ChatPanel; MessageQuiz puts a QuizCard under each reply that carries a quiz
    ├── ○ /dev/primitives              static  primitive gallery; notFound() in production builds
    └── ○ /_not-found                  static  SiteLayout
ƒ /api/auth/[...path]                  route handler: Neon Auth proxy
```

### Keeping the document page fast

- **Position:** the page and passage change on every scroll, so they live in `ReaderPositionProvider`. Only what is inside `AtReaderPosition` re-renders when they change.
- **Header over the page:** `ReadingFrame` lays the header over the document and slides it away when the reader scrolls down by hand on a touch screen, so the text never moves. Scrolling up or any other input brings it back, a jump made by the app doesn't hide it, and with a mouse it always stays. `--header-height` never changes and keeps the first page and every jump clear of the header; `--header-shown` drops to zero while it is hidden, and the side panels follow it. The page controls and bookmark ignore it and stay on screen.
- **Place on a page:** `utils/page-spot.ts` measures where the top of the visible text falls as a share of the page's height. Zooming, resizing and bookmarks all return to that spot. The document waits for its bookmark before it opens, so page 1 never flashes first.
- **Drafts:** a half-written question or note is state of its own form. Typing never re-renders the reader, the replies or the other sections.
- **Long lists:** PDF pages, replies and note sections are memoised, so handlers passed to them must be stable (`useStableCallback`, `useCallback`). Note sections get formatted text, menus and dragging only once they come near the view; until then they show plain text, which browser search still finds.
- **Loading:** `usePrefetchWorkspace` asks for the file link and the chat data alongside the document. PDF pages show at the middle page's size first and are corrected once every page is measured.
- **Phone screens:** the on-screen keyboard covers the page without changing `100dvh`, and iOS slides the page up under it. `useVisibleArea` writes the part that is really visible to `--visible-top` and `--visible-height`, only while a text field has focus. The rest of the time they are unset and CSS falls back to `100dvh`, because iOS can keep reporting an old, shorter height after the keyboard closes or the browser's toolbar hides. The reader (`fills-visible-area`), dialogs, the site header and notifications are placed with them, so use these instead of `h-dvh` or `top-0` for anything that must stay in view.
- **Saved files:** `lib/saved-files.ts` keeps each opened file in the browser's cache storage, so it downloads once per device. The API still checks access before the reader opens. Signing out removes them all, and `SavedFilesCleanup` removes any whose document is gone, whenever the Library or a course page loads the document list. If storage is full or blocked, the file downloads each time. A download fails only after 30 seconds without data.

## 4. Data model

```mermaid
erDiagram
    DOCUMENTS ||--o{ CHUNKS : "split into"
    COURSES ||--o{ DOCUMENTS : groups
    CONVERSATIONS ||--o{ MESSAGES : contains
    COURSES ||--o{ NOTES : has
    NOTES |o--o{ NOTES : "contains"
    NOTES ||--o{ NOTE_PAGE_LINKS : has
    DOCUMENTS ||--o{ NOTE_PAGE_LINKS : "linked by"
    DOCUMENTS ||--o| BOOKMARKS : has
    DOCUMENTS |o--o{ MESSAGES : "asked in"
    CONVERSATIONS ||--o{ QUIZZES : contains
    MESSAGES |o--o| QUIZZES : offers
    DOCUMENTS ||--o{ QUIZZES : "quizzed on"
    QUIZZES ||--o{ QUIZ_QUESTIONS : asks
    MESSAGES |o--o| NOTES : "saved as"
    MESSAGES |o--o{ CITATIONS : cites
    NOTES |o--o{ CITATIONS : cites
    DOCUMENTS |o--o{ CITATIONS : "cited by"

    DOCUMENTS {
        uuid id PK
        uuid user_id
        uuid course_id FK
        int course_position
        text title
        text display_name
        text file_type
        text storage_key
        text upload_status
        text index_status
    }
    CHUNKS {
        uuid id PK
        uuid document_id FK
        int chunk_index
        text figure_number
        text text
        vector embedding
        tsvector search_vector
        jsonb location
    }
    COURSES {
        uuid id PK
        uuid user_id
        text name
        text description
        boolean is_unsorted
    }
    CONVERSATIONS {
        uuid id PK
        uuid user_id
        text title
    }
    MESSAGES {
        uuid id PK
        uuid conversation_id FK
        uuid document_id FK
        int page
        text role
        text content
        text status
        text model
        text prompt_version
        jsonb reader_context
        jsonb quiz_request
    }
    NOTES {
        uuid id PK
        uuid course_id FK
        uuid message_id FK
        uuid parent_id FK
        int position
        text title
        text content
    }
    NOTE_PAGE_LINKS {
        uuid id PK
        uuid note_id FK
        uuid document_id FK
        jsonb location
        int position
    }
    BOOKMARKS {
        uuid document_id PK,FK
        int page
        float page_offset
    }
    CITATIONS {
        uuid id PK
        uuid message_id FK
        uuid note_id FK
        uuid document_id FK
        int position
        text source_id
        jsonb location
    }
    QUIZZES {
        uuid id PK
        uuid user_id
        uuid conversation_id FK
        uuid message_id FK
        uuid document_id FK
        int start_page
        int end_page
        text topic
        timestamptz exhausted_at
    }
    QUIZ_QUESTIONS {
        uuid id PK
        uuid quiz_id FK
        int position
        text kind
        text question
        jsonb answer_key
        jsonb passages
        text status
        text answer
        text verdict
    }
    AI_USAGE {
        uuid id PK
        uuid user_id
        text kind
        text model
        int input_tokens
        int output_tokens
        numeric cost
    }
    PROFILES {
        uuid user_id PK
        text username
        text avatar_key
    }
```

The diagram shows the main columns. The full schema is in `db/migrations/`, applied with `uv run python -m migrate` in `apps/api`.

- **documents:** `title` is the uploaded file name and never changes; `display_name` is what the user renames and sees.
- **chunks:** searchable passages, with a vector for dense search and a `tsvector` for keyword search. `figure_number` is set on a figure's chunk when its caption has a number, such as `9.13`. Documents indexed before this column have none until they are indexed again.
- **courses:** a document is in exactly one course, `documents.course_id`. Every student can have one built-in course, Unsorted (`courses.is_unsorted`), created when a document first loses its course: it can't be renamed, deleted or added to ([ADR 0003](adr/0003-unsorted-is-a-real-course.md)). A course can't be empty, so losing its last document deletes it; the API answers 409 unless the request confirms that. The rules live in `core/courses.py`, because both `courses` and `documents` can empty a course, and an advisory lock per student keeps two changes from racing. A Library upload makes one course for its batch, titled by the chat model from the file names. `documents.course_position` is the reading order; documents uploaded into a course have no position and come last, oldest first. The course page, course covers, the reader's shelf and its previous and next shortcuts all follow it.
- **conversations:** belong to the user, not a document, so they survive a document's deletion.
- **messages:** `reader_context` holds the passages selected when asking, each with its `document_id`. `document_id` and `page` are where the reader was when the question was asked; a page without a document means that document was deleted. Both are null on replies older than these columns. `quiz_request` is set on a reply that offers a quiz: its pages, topic and the reader's words.
- **Retrying a reply:** `POST /conversations/{id}/messages/{question_id}/retry` streams like a new message, with the question's saved document, page and passages, and the model and scope sent with the retry. Only the newest question can be retried, and never when its reply carries a quiz. The old reply is deleted when the new one is saved, under a lock on the chat, so two retries at once leave one reply. If the retry fails or is stopped, an old reply with text is kept, and the usage is still recorded.
- **Saving a reply:** the usage is committed first, so a reply that can't be saved is still charged. If the chat was deleted while the reply streamed, the stream ends with an error that says so. If only a cited document was deleted, the reply is saved and that citation has no document.
- **notes:** Markdown that belongs to a course, not to a document or page ([ADR 0002](adr/0002-notes-belong-to-courses.md)). Written by the user or copied from a chat reply. A reply is saved at most once, to the course of the document open at that moment; editing the note leaves the reply alone, and deleting the chat keeps the note. Notes are deleted with their course. Unsorted stays when its last document leaves, but its notes go.
- **Note sections:** a course's notes form one tree, up to 4 levels deep; the student sees each note as a section, and its heading size comes from its depth. `parent_id` must be in the same course (composite foreign key) and `position` counts from 0 among siblings. `features/notes/tree.py` changes the tree under an advisory lock per course, renumbers the siblings, and answers 409 when a place no longer exists or is too deep. Deleting a section deletes everything inside it.
- **note_page_links:** pages the student linked to a note ([ADR 0004](adr/0004-students-link-pages-to-notes.md)). Deleted with the note or the document. The browser checks the page against the open document, because the API doesn't store page counts.
- **bookmarks:** at most one per document, so the document is the key and its owner is the bookmark's owner. `page_offset` is a share of the page's height, which is why it fits any screen or zoom. It is slightly negative when the end of the previous page was still showing.
- **citations:** belong to one message or one note. If the cited document is deleted, the row stays with a null `document_id`.
- **quizzes:** one document, optionally a page range, a topic or both, attached to the reply that offered it (`message_id`, unique). A quiz never ends: `exhausted_at` only marks that nothing is left to ask. `topic_chunk_indexes` keeps the topic's search matches, best first. Deleting the document or the conversation deletes its quizzes.
- **quiz_questions:** `answer_key` is never sent while the question is open. `passages` is a copy of the text the question was written from, so an answer can still be checked after the document is re-indexed. Quiz questions are not messages. Chat is given the conversation's most recently used quiz as separate data.
- **ai_usage:** one row per recorded model call (`chat`, `embedding` or `rerank`). A chat call that fails partway is charged on an estimate, and indexing records each batch as it finishes, so a failed run still counts. Today's total across all users is checked against `GLOBAL_DAILY_LIMIT_USD`.
- **profiles:** created by a trigger on sign-up. `username` is null for Google users until they set one. `llm_credit` (chat, understanding a message, quizzes, rerank) and `embedding_credit` (indexing, query embedding) start at $1.40; a pg_cron job runs `refill_credits()` at midnight UTC to add $0.20 each, up to $1.40. A paid call may push a balance negative once; while negative, new paid questions, vector search and indexing are refused.

## 5. Tracing

Traces go to Langfuse when `TRACING_ENABLED` is true and both Langfuse keys are set. `LANGFUSE_BASE_URL` decides which one:

- **Production** uses Langfuse Cloud, on the free plan of 50,000 units a month. Every trace, step and score is a unit. Production used about 1,600 in December 2026. At 25,000 a month, choose between the paid plan and a server of our own.
- **Development and evals** use the local Langfuse at `http://localhost:3100`, which has no limit. It has its own containers and volumes, and keeps traces until they are deleted. `apps/api/.env.local` points at it, because dev and evals were 97% of the cloud usage.

- Model calls are traced in `core/ai`, so features don't trace them.
- Generations record model, tokens and cost. Chat also records prompt version, time to first token and output speed.
- Silent fallbacks (understand, search, rerank, note title, note place, describe figure) add a `<step>-fallback` warning event.
- If Langfuse is down, the app keeps working. Evals refuse to start, and they also refuse to trace to a hosted Langfuse. `TRACING_ENABLED=false` runs them without traces.

**Chat**, one trace per reply, grouped by user and conversation:

```
chat-reply
├── understand           search query, whether a quiz is wanted, its pages and topic
├── figure-lookup        figure numbers in the question, and the figures found
├── retrieve             hybrid_rerank, top 5 passages
│   ├── keyword-search   BM25, top 25
│   ├── embed-query
│   ├── vector-search    pgvector, top 25
│   └── rerank
├── chat                 streamed answer
└── save-reply
```

The chat scope limits `retrieve` to the whole library (`global`), the open document (`document`) or the documents in the open document's course (`course`). The reader starts on `course`, or on `document` in Unsorted. With `none`, retrieve is skipped. The prompt then has no `library_evidence` at all, and `NOT_SEARCHED_INSTRUCTIONS` replaces the rules about gaps. The same goes for a scope with no indexed documents. After a search it is always there, even when empty, and a reply that goes beyond it has to say so first. `understand` always runs, because any message can ask for a quiz. A message that only asks for a quiz stops after it: code writes the one-line reply. The page then calls `PUT /messages/{id}/quiz`, which writes the first question ([ADR 0001](adr/0001-chat-records-a-quiz-request.md)). Each reply stores its scope in `messages.scope`.

**Quiz**, one trace per question written and one per short answer checked, grouped by user and conversation. Multiple choice, "I don't know" and Skip make no model call, so they have no trace.

```
quiz-question
├── retrieve             first question of a quiz with a topic: finds its passages
└── quiz-write           one per decision: ask, look around or give up
quiz-grade
└── quiz-grade           a mark per key point, and incorrect claims
```

Both carry the quiz and question ids. `quiz-question` also records the page scope, the topic, the question kind and each decision; `quiz-grade` records the verdict.

**Note title**, one trace per title written, `note-title`, grouped by user. The cheapest available chat model writes it, on chat credit, when a note is written without a title.

**Note place**, one trace per saved reply, `note-place`, grouped by user. The same model, through `core/small_model.py`, picks the section to put the reply inside and its title. It sees the question, the start of the reply and the outline's titles, never the text of other notes. The code checks its choice, and anything unusable means the top level.

**Indexing**, one trace per document:

```
index-document
├── read-file
├── parse-file
├── describe-figures     one generation per figure
└── embed-documents      one per batch
```

**Evals** are Langfuse experiments. Each run copies its questions to a dataset, `questions_v2` or `messages_v1`, and git stays the source of truth. Every question in an experiment is one trace, so runs can be compared side by side:

| Eval | One experiment per | Scores |
| :--- | :--- | :--- |
| Retrieval | run and strategy | `hit@5`, `mrr`, `ndcg@5`, `precision@5` |
| Generation | run | `gap_disclosure`, `faithfulness`, `citation_correctness`, `answer_correctness`, with the judge's reason as the comment |
| Intent | run | `quiz`, `answer`, `pages`, `topic` |

```
experiment-item-run
├── experiment-item-task          the same steps as chat-reply, and judge-* in generation
└── experiment-item-evaluation    the scores
eval-rewrite                      retrieval only, one per question, shared by the strategies
```

A question the judge failed on has no score for that criterion. Indexing the test documents gives normal `index-document` traces. The results file stays the source for reports.

**Open before the beta:** traces contain prompts, passages and answers, so users' document text reaches Langfuse. The privacy policy must say so.

## 6. Design decisions and trade-offs

| Decision | Why | Trade-off |
| :--- | :--- | :--- |
| Vertical slices, no cross-feature imports | Independent features are faster to work on | Some small queries are duplicated |
| Cloud Tasks and Cloud Run for indexing, Postgres keeps the status ([ADR 0007](adr/0007-cloud-run-and-cloud-tasks.md)) | No always-on worker, and enough memory and time for OCR | One document at a time, and at most 25 minutes each |
| One HTTP call to Cloud Tasks instead of Google's client library | No new packages, and a smaller API that starts faster | The request and its sign-in token are built by hand in `core/queue.py` |
| Conditional claim and an attempt cap in Postgres | Repeated calls are safe, and a broken document stops after 3 attempts | A crashed run blocks its document for 5 minutes before a retry |
| No sweeper for lost jobs | Fewer parts; the queue itself retries | If a call is lost some other way, the student has to press retry after 5 minutes |
| pgvector and full-text search in Postgres | Simplicity: one database for everything | Search load shares the main database |
| Hybrid search plus reranking | Best result in the earlier retrieval eval, on clean PDFs: Hit@5 0.983, against 0.906 for dense alone | Extra latency and cost per question |
| Figures are described once, while indexing | Search can find a figure by what it shows, and a question costs nothing extra | Indexing takes longer and costs about $0.00014 per figure, also for figures nobody asks about. A misread figure gives a wrong answer with a citation |
| Fall back when understanding, rerank or one search fails | The user still gets an answer | Quality can drop unnoticed, so each fallback is logged and traced |
| Signed URLs straight to R2 | Large files don't pass through the API on upload or reading | The bucket needs CORS rules, and the API must check each file after upload |
| Opened files are saved on the device | Reopening uses no mobile data | A file stays on the device until sign-out, or until the document list loads after it is deleted |
| Browser calls FastAPI directly, not through Next.js | No extra hop or proxy code, and simple SSE streaming | CORS setup, and browser code can read the access token, so an XSS bug could leak it |
| Rows deleted before their files | A storage error can't leave a document whose file is gone | A file that fails to delete stays in the bucket until someone removes it by hand |
| Replies saved once, when the stream ends | No database connection is held while the model streams | If the API crashes mid-reply, the partial text is lost |
| Rate limits in API memory | No extra infrastructure | Counts reset on restart and aren't shared between API instances |
| Credit and global caps checked before each call | Balances on `profiles`, global total from `ai_usage` | Parallel requests can go slightly over |
| The quiz model returns its decision as structured output, not tool calls | Three possible decisions and at most a few steps; the same code works for every provider, and code checks each decision | A new kind of decision means changing the schema and the code that carries it out |
| The model the reader picked also checks short answers | One choice, one cost level | How strict the marking is varies by model |
| Saving a note waits up to about 5 seconds for its title and place | Both are there when the note appears, with no background job | A slow model delays the save; on failure or no credit the first line is the title and it goes last at the top level |
| Notes are rows in a tree, not one rich text document | Moving, linking and saving a reply each touch one section, and citations stay with it | No text outside a section, and one section is edited at a time |
| Citations in their own table | Old replies keep their citations after a document is deleted | Saving a note copies its message's citation rows |
