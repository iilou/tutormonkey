# Deploying TutorMonkey

Three processes: the Next.js web app, the FastAPI API and exactly one indexing worker. The API and worker share one image and differ only in the start command.

## Web (`apps/web`)

- `NEXT_PUBLIC_*` values are built into the browser bundle by `pnpm build`. Build the image with the production values; changing them later needs a rebuild.
- `NEXT_PUBLIC_API_URL` is the public https URL of the API. `NEXT_PUBLIC_APP_URL` is the public https URL of the web app.
- `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (at least 32 random characters) and `DATABASE_URL` are read at runtime on the server only.
- Start with `pnpm start`. It listens on all interfaces; set `PORT` if the host needs another port.

## API and worker (`apps/api`)

- Image: `docker build --tag tutormonkey-api apps/api`. It runs as a non-root user, holds no secrets, and takes every setting from the environment at runtime.
- API: the image's default command, uvicorn with one process on `$PORT` (8000 if unset) and proxy headers on. Point the host's health check at `/health`.
- Worker: the same image with the command `python -m app.features.indexing.worker`. It has no health endpoint. It exits on SIGTERM; a document it was indexing is re-queued when the next worker starts. Run exactly one, and stop the old one before the new one starts on a redeploy: a starting worker re-queues every document marked `processing`, so two overlapping workers index the same document twice.
- `ENVIRONMENT=production` (the default). `API_DOCS_ENABLED` defaults to false.
- `APP_URL` must equal the web app's origin exactly (https, no trailing slash). It is the only CORS origin the API allows.
- `DATABASE_URL` is Neon's pooled connection string (the `-pooler` host). Prepared statements are already off for it in `core/db.py`. `NEON_AUTH_BASE_URL` is the Neon Auth URL from the Neon console; the API reads its JWKS from there.
- Set `GLOBAL_DAILY_LIMIT_USD` above 0. It caps the AI spend of all users together per UTC day. At 0, paid chat models are hidden, indexing fails and reranking is skipped, and the API logs a warning on start-up.
- Enable the `pg_cron` extension on the Neon branch before running the baseline migration. It schedules `refill_credits()` at midnight UTC, which adds $0.20 to each user's chat and indexing credit, up to $1.40. Cron jobs only run while the compute is awake, so turn off scale-to-zero or a refill can be skipped.
- Set a monthly spending limit at OpenAI, Anthropic and Voyage too; the daily caps are checked before spending, so parallel requests can go past them.
- The rate limits are counted in memory per API process. With more than one API instance each counts separately.

## Neon (console)

The database and sign-in both live in one Neon project. Neon Auth creates the `neon_auth` schema that `profiles` points at, so enable Neon Auth before applying migrations.

- Auth: add the web app's domain as a trusted domain, and enable email and Google sign-in.
- Google: for production, use your own Google OAuth client and add Neon Auth's callback URL to it.
- Email: configure a sender, or password reset codes won't arrive.
- Apply migrations with `uv run python -m migrate` in `apps/api`. It runs each new file in `db/migrations` in its own transaction against `DATABASE_URL` and records it in `schema_migrations`.

## Cloudflare R2

The browser uploads and downloads files directly, so the bucket CORS policy must allow the web app's origin:

- Allowed origins: the production web URL, plus `http://localhost:3000` for development.
- Allowed methods: `PUT`, `GET`, `HEAD`.
- Allowed headers: `Content-Type`, `If-None-Match`, `Range`.

The API talks to R2 from the server, so its own URL doesn't need to be listed.

## CI

`.github/workflows/ci.yml` runs on pull requests into `dev` and `main` and on pushes to them. Job `api`: ruff check, ruff format check, pytest against a pgvector Postgres service, docker build. Job `web`: lint, typecheck, test, build with placeholder `NEXT_PUBLIC_*`, Neon Auth and database values. It uses no secrets. To make it block merging, require the `api` and `web` checks under Settings → Branches for `dev` and `main`.
