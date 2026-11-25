# TutorMonkey

TutorMonkey is an AI-assisted document reader. The Next.js web app lives in `apps/web` and the FastAPI service in `apps/api`.

## Local setup

Use Node.js 24, pnpm 12.21.0, Python 3.12, and [uv](https://docs.astral.sh/uv/).

Create the local environment files once from the repository root. In PowerShell:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

On macOS or Linux, use `cp` in place of `Copy-Item`. Local environment files are ignored by Git. The public home page and API health check run without Supabase.

Start the API in one terminal from the repository root:

```sh
cd apps/api
uv sync --locked
uv run --locked uvicorn app.main:create_app --factory --reload --env-file .env --port 8000
```

Start the web app in a second terminal from the repository root:

```sh
cd apps/web
pnpm install --frozen-lockfile
pnpm dev
```

Open the origin configured by `APP_URL`, which defaults to [http://localhost:3000](http://localhost:3000). The home page should display **API is healthy.** The [FastAPI health endpoint](http://127.0.0.1:8000/health) should return `{"status":"ok"}`.

The **Library** link opens the dashboard at `/dashboard` after sign-in. The **Theme** control follows your system by default and remembers a manual choice in your browser.

- `TUTORMONKEY_API_URL` is the server-side API origin used by Next.js. If you change the API port, update this URL in `apps/web/.env.local` and restart the web server.
- `TUTORMONKEY_API_DOCS_ENABLED` controls whether the API exposes its interactive docs and OpenAPI schema. It defaults to `true`.

## Google sign-in

1. In Google Cloud, create a Web OAuth client with the Supabase Auth callback `https://<project-ref>.supabase.co/auth/v1/callback` as an authorized redirect URI. Add its client ID and secret to the Google provider in Supabase Auth. Enable Google and keep other sign-in providers disabled. [Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
2. In Supabase Auth URL Configuration, allow the exact app callback `<APP_URL>/auth/callback`, such as `http://localhost:3000/auth/callback`. Use the same hostname when opening the app. [Supabase redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls)
3. Set the same `SUPABASE_URL` in `apps/web/.env.local` and `apps/api/.env`. Set `SUPABASE_PUBLISHABLE_KEY` and `APP_URL` in the web environment file. FastAPI verifies ES256 or RS256 user tokens using the project's public signing keys. [Supabase signing key setup](https://supabase.com/docs/guides/auth/signing-keys)
4. Restart both apps. Choose **Continue with Google**, confirm that the Library opens, reload to confirm the session persists, then sign out and confirm that opening `/dashboard` returns to sign-in.

## Verification

Run `uv run --locked python -m pytest` in `apps/api` to check health, configuration, and signature and claim validation on `GET /auth/session`. Run `pnpm build` in `apps/web` to type-check and build the web app. The build can run with the API stopped.

Run `pnpm test:e2e` in `apps/web` with Google Chrome installed. The tests cover keyboard navigation, the narrow layout, theme persistence, and the OAuth callback, refresh, and sign-out flow with a local fixture. Playwright uses ports 3100 and 3101.

## Documents database

Use a local or disposable Supabase development project. For a fresh local instance, run `supabase init` once from the repository root, then run `supabase start` to start the local stack and apply migrations. For an existing local instance, run `supabase migration up --local`. [Supabase local development](https://supabase.com/docs/guides/local-development/cli-workflows)

Set `DATABASE_URL` in `apps/api/.env` to the database connection URL for the same Supabase project that issues the app's user tokens. Use a direct connection or session pooler URL. For local Supabase, use the database URL reported by `supabase status`. The API uses a bounded pool. Connect as the table owner in local development, or use an approved backend role with table access that can bypass row-level security. The migration revokes access for the Supabase Data API roles. [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

FastAPI exposes `GET /documents/{document_id}` for owner-only metadata. Next.js forwards browser requests for content URLs and position saves through authenticated, same-origin routes. Errors have a `code` and a human-readable `detail`. A successful position save returns HTTP 204. PDF positions use a one-based `page`. Text positions use a zero-based UTF-16 code-unit `offset` into the decoded text, matching JavaScript string indexing.

To include the migration and document ownership integration tests, set `TEST_DATABASE_URL` in the test shell to an empty, disposable local PostgreSQL database named `tutormonkey_test` and rerun the API test command. Use the disposable PostgreSQL cluster's administrator connection. The fixture creates representative Supabase roles and `auth.users` within a transaction and rolls back after each test.

## Private uploads

In Cloudflare R2, use a private bucket with public access and custom domains disabled. Configure bucket-scoped object read and write credentials as `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME` in `apps/api/.env`.

Add an R2 bucket CORS rule for the exact web origin in `APP_URL`, including the configured hostname and port. Keep any other still-needed rules when editing the policy. [Cloudflare R2 CORS configuration](https://developers.cloudflare.com/r2/buckets/cors/)

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["Content-Type", "If-None-Match"],
    "MaxAgeSeconds": 300
  }
]
```

- `UPLOAD_MAX_BYTES` defaults to 10 MiB and can be configured up to 25 MiB. Uploads must contain at least one byte. Text must be UTF-8, with an optional UTF-8 BOM. PDFs must be readable, unencrypted, and contain at least one page.
- `UPLOAD_URL_TTL_SECONDS` defaults to five minutes and accepts 60–900 seconds. Each attempt gets a new object key. The signed PUT binds the exact length, binary media type, and `If-None-Match: *`. The browser supplies `Content-Length` automatically. FastAPI verifies the stored size and bytes before marking the document available. [Cloudflare R2 conditional writes](https://developers.cloudflare.com/r2/api/s3/conditional-operations/)
- Use **Check upload** on a pending row if the transfer finished but confirmation was interrupted. If the transfer did not finish or validation failed, submit the file again to start a new attempt.

## Reading documents

Open an available document from the Library. FastAPI issues a private 60-second GET URL only for the owner of an available document. The browser fetches the bytes directly from R2 and requests a fresh URL once if the transfer fails. Keep GET allowed in the bucket's CORS rule.

The PDF reader renders one page at a time and supports page navigation, zoom, document-wide text search, and selection capture. Search reports matching pages. PDFs without a text layer can still be viewed. The text reader preserves line breaks in a bounded scrolling region. Use **Capture selection** to record a PDF page or UTF-16 text offsets in the current reader session.

The reader saves the PDF page or the text offset at the top of the visible area after a short pause. It restores that position when you reopen or reload. The API validates position shape, ownership, and availability. The reader clamps saved positions to the PDF page count or decoded text length. The tab temporarily retains an unacknowledged position during refresh.

The web build and dev commands stage the pinned PDF.js worker, fonts, and other assets under `apps/web/public/pdfjs`. They are served by the application.

## Contextual chat and saved annotations

Apply the database migrations and set positive usage limits to enable hosted chat. Set the key for each provider you want to use in the API's environment, then restart the API.

| Provider | Allowlisted model | API environment key |
| --- | --- | --- |
| OpenAI | `gpt-5.4-mini-2026-03-17` | `OPENAI_API_KEY` |
| DeepSeek | `deepseek-flash` | `DEEPSEEK_API_KEY` |
| Anthropic | `claude-haiku-5-5` | `ANTHROPIC_API_KEY` |

OpenAI is the default when enabled, followed by DeepSeek, Anthropic, and Ollama. The model picker explains where the question, previewed context, and relevant history go before sending.

For local development, run Ollama on the API machine at `127.0.0.1:11434` with `OLLAMA_NO_CLOUD=1`, pull `qwen3:4b-q4_K_M`, and set `TUTORMONKEY_ENV=development` and `CHAT_ENABLE_OLLAMA=true` before restarting the API. The API checks for the installed tag on startup. Ollama records token usage at zero provider cost and is available with hosted budgets unset. [Ollama local-only mode](https://docs.ollama.com/faq)

The `contextual-v1` prompt keeps at most six recent complete turns that fit alongside the question and supplied passages. The question and fallback excerpt are each capped at 2,000 UTF-16 units. Up to 24 selected passages can contribute a combined 6,000 UTF-16 units. Hosted models have a 24,576-token input budget and Ollama has an 8,192-token input budget, both estimated conservatively from UTF-8 bytes plus framing. All use a 1,024-token output cap and a 45-second provider deadline. The adapters disable automatic retries. OpenAI receives `store: false`. Provider tests exercise the SDKs with mocked transports.

Use **Save as annotation** on a completed reply and open the **Annotations** tab to view it. Its response text and supplied page or text-offset links survive conversation deletion. Selecting a source opens that location in the reader. Deleting the document removes its annotations.

Open a conversation, review the context preview, and send a question. **Stop** closes the stream. The API saves any received text and reconciles usage when the stream finishes or disconnects. The reader checks saved history after an interruption and only sends again when you explicitly submit a new question.

### Chat usage and recovery

- `CHAT_DAILY_USER_LIMIT_USD` is the per-account ceiling and resets at midnight UTC. `CHAT_GLOBAL_LIMIT_USD` caps cumulative spend and outstanding reservations across accounts. Both default to zero and must be positive for hosted inference.
- Admission reserves the model's maximum permitted input and output cost in the same transaction that saves the request and its messages. A PostgreSQL transaction lock serializes budget mutations across API processes. The global check sums the daily balances, which keeps one source of truth and adds work as the usage history grows.
- The ledger uses model-specific standard rates and accounts for DeepSeek at peak, uncached rates as a conservative estimate. It retains the requested model and any model ID reported by the provider. [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing/) · [Claude Haiku 5.5 pricing](https://platform.claude.com/docs/en/models/haiku-5-5/overview)
- A UUID idempotency key is scoped to the signed-in account. Reusing it for the same conversation and model returns the original request without authorizing another dispatch. Use a fresh key for a new submission. `GET /ai/requests/{id}` returns the request status while its document and conversation are accessible.
- Reservations and dispatch claims expire after two minutes. The API checks up to 50 expired requests on startup and every 30 seconds. An undispatched request releases its full reservation. A dispatched request with unknown usage is charged its full reservation until reported usage arrives. Reconciliation adjusts the original UTC date's balance once, including requests that crossed midnight.
- Apply the chat usage migration to the local development database before exercising the status endpoint. Usage tests also create and drop an isolated database on the disposable PostgreSQL cluster to verify concurrent requests with independent connections.

## Clean up abandoned uploads

To delete an owned document, choose **Delete** in the Library and confirm. The API hides the document and stops issuing download URLs before deleting the R2 object. It removes the database row after storage cleanup succeeds. If storage is unavailable, use **Retry deletion** in the Library. Previously issued download URLs can remain valid until the object is removed or the 60-second URL expires.

For manual maintenance, select pending or failed records at least 24 hours old. Mark each eligible row `deleting` in a database transaction using an update conditioned on both its current state and age, then delete its object and metadata in that order. Retry remaining `deleting` records on the next pass.

An already issued PUT URL can recreate an object at its original key until the URL expires. That key has no readable document record after deletion and is never reused. Reconcile R2 objects under `documents/` with no database row using the same 24-hour age cutoff, and repeat the inventory scan to catch late writes. Keep object keys and signed URLs out of shared logs.

## Milestone 1 verification

- The migration ran on clean PostgreSQL and all 24 API tests passed. Two independently signed identities exercise access to listing, metadata, download URLs, upload completion, reading-position updates, and deletion.
- The production web build and all 13 Chrome tests passed. The tests use a local OAuth fixture and exercise upload and deletion retries, keyboard reader controls, PDF search across text runs, selection, position restoration after reload or rapid reopen, and expired download recovery.
- A live check confirmed that the configured database enables row-level security on documents and denies the Supabase Data API roles. A synthetic object in the configured R2 bucket passed signed upload and download, unsigned access denial on the S3 endpoint, and read-after-delete verification. The synthetic object was removed.
- The project owner confirmed the live upload and reader workflow. The live two-Google-account walkthrough, live sign-out and session restoration, and verification of the bucket’s public domain settings remain open. The [Milestone 1 checklist](https://app.notion.com/p/41e1781afc818094b4bcda35bf640244) records the acceptance status.
