# Deploying TutorMonkey

Three processes: the Next.js web app, the FastAPI API and exactly one indexing worker. The API and worker share one image and differ only in the start command.

## Web (`apps/web`)

- `NEXT_PUBLIC_*` values are built into the browser bundle by `pnpm build`. Build the image with the production values; changing them later needs a rebuild.
- `NEXT_PUBLIC_API_URL` is the public https URL of the API. `NEXT_PUBLIC_APP_URL` is the public https URL of the web app.
- `SUPABASE_SECRET_KEY` is read at runtime on the server only.
- Start with `pnpm start`. It listens on all interfaces; set `PORT` if the host needs another port.

## API and worker (`apps/api`)

- Image: `docker build --tag tutormonkey-api apps/api`. It runs as a non-root user, holds no secrets, and takes every setting from the environment at runtime.
- API: the image's default command, uvicorn with one process on `$PORT` (8000 if unset) and proxy headers on. Point the host's health check at `/health`.
- Worker: the same image with the command `python -m app.features.indexing.worker`. It has no health endpoint. It exits on SIGTERM; a document it was indexing is re-queued when the next worker starts. Run exactly one, and stop the old one before the new one starts on a redeploy: a starting worker re-queues every document marked `processing`, so two overlapping workers index the same document twice.
- `ENVIRONMENT=production` (the default). `API_DOCS_ENABLED` defaults to false.
- `APP_URL` must equal the web app's origin exactly (https, no trailing slash). It is the only CORS origin the API allows.
- `DATABASE_URL` is Supabase's transaction pooler (port 6543). Prepared statements are already off for it in `core/db.py`.
- Set `GLOBAL_DAILY_LIMIT_USD` above 0. It caps the AI spend of all users together per UTC day. At 0, paid chat models are hidden, indexing fails and reranking is skipped, and the API logs a warning on start-up.
- Enable the `pg_cron` extension in the Supabase project before running the credits migration. It schedules `refill_credits()` at midnight UTC, which adds $0.20 to each user's chat and indexing credit, up to $1.40.
- Set a monthly spending limit at OpenAI, Anthropic and Voyage too; the daily caps are checked before spending, so parallel requests can go past them.
- The rate limits are counted in memory per API process. With more than one API instance each counts separately.

## Supabase (hosted dashboard)

`supabase/config.toml` only configures the local stack. In the hosted project:

- Authentication → URL configuration: Site URL is the web app's URL, and `https://<web domain>/auth/callback**` is an allowed redirect.
- Google provider: add the production callback to the Google OAuth client.
- Custom SMTP, or confirmation and password reset emails won't arrive.
- Apply migrations with `npx supabase db push`.

## Cloudflare R2

The browser uploads and downloads files directly, so the bucket CORS policy must allow the web app's origin:

- Allowed origins: the production web URL, plus `http://localhost:3000` for development.
- Allowed methods: `PUT`, `GET`, `HEAD`.
- Allowed headers: `Content-Type`, `If-None-Match`, `Range`.

The API talks to R2 from the server, so its own URL doesn't need to be listed.

## CI

`.github/workflows/ci.yml` runs on pull requests into `dev` and `main` and on pushes to them. Job `api`: ruff check, ruff format check, pytest against a pgvector Postgres service, docker build. Job `web`: lint, typecheck, test, build with placeholder `NEXT_PUBLIC_*` values. It uses no secrets. To make it block merging, require the `api` and `web` checks under Settings → Branches for `dev` and `main`.
