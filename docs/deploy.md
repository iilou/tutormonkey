# Deploying TutorMonkey

Three processes: the Next.js web app, the FastAPI API, and the indexer, a private service that a Cloud Tasks queue calls once per document. The API and the indexer run on [Google Cloud Run](#google-cloud).

> The live site has run on Google Cloud since 2027-01-01. Railway and AWS stay up until step 6 of [the plan](specs/google-cloud-hosting.md), as the way back. To go back, set `NEXT_PUBLIC_API_URL` in Vercel to `https://tutormonkey-production.up.railway.app/` and redeploy, then enable the `tutormonkey-indexing-SweepFunctionEveryFiveMinutes` rule in EventBridge (`us-east-2`). It is disabled because it took files from the Google queue. Their code and guide are in git at `ffb8d26`. Don't deploy newer code to Railway: the API refuses to start there without the Google queue settings.

## Web (`apps/web`)

- `NEXT_PUBLIC_*` values are built into the browser bundle by `pnpm build`. Build the image with the production values; changing them later needs a rebuild.
- `NEXT_PUBLIC_API_URL` is the public https URL of the API. `NEXT_PUBLIC_APP_URL` is the public https URL of the web app.
- `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (at least 32 random characters) and `DATABASE_URL` are read at runtime on the server only.
- Start with `pnpm start`. It listens on all interfaces; set `PORT` if the host needs another port.

## API (`apps/api`)

- Image: `docker build --tag tutormonkey-api apps/api`. It runs as a non-root user, holds no secrets, and takes every setting from the environment at runtime.
- API: the image's default command, uvicorn with one process on `$PORT` (8000 if unset) and proxy headers on. Point the host's health check at `/health`.
- `ENVIRONMENT=production` (the default). `API_DOCS_ENABLED` defaults to false.
- Indexing: set `INDEXING_QUEUE` (the queue's full name), `INDEXER_URL` and `QUEUE_SERVICE_ACCOUNT` (the account the queue calls the indexer as). The deploy workflow sets all three. The API refuses to start in production without them. It signs in to the queue as its own Cloud Run service account, so there is no key to set.
- `APP_URL` must equal the web app's origin exactly (https, no trailing slash). It is the only CORS origin the API allows.
- `DATABASE_URL` is Neon's pooled connection string (the `-pooler` host). Prepared statements are already off for it in `core/db.py`. `NEON_AUTH_BASE_URL` is the Neon Auth URL from the Neon console; the API reads its JWKS from there.
- Set `GLOBAL_DAILY_LIMIT_USD` above 0. It caps the AI spend of all users together per UTC day. At 0, paid chat models are hidden, indexing fails and reranking is skipped, and the API logs a warning on start-up.
- Enable the `pg_cron` extension on the Neon branch before running the baseline migration. It schedules `refill_credits()` at midnight UTC, which adds $0.20 to each user's chat and indexing credit, up to $1.40. Cron jobs only run while the compute is awake, so turn off scale-to-zero or a refill can be skipped.
- Set a monthly spending limit at OpenAI, Anthropic and Voyage too; the daily caps are checked before spending, so parallel requests can go past them.
- The rate limits are counted in memory per API process. With more than one API instance each counts separately.

## Indexer (`apps/api/Dockerfile.indexer`)

The same code as the API with a different entry point, `app/indexer.py`, plus the `parsers` packages. RapidOCR's models come inside its package, so nothing is downloaded at runtime.

- **Size:** 4 CPUs, 4 GB, one document at a time, at most one copy.
- **Answers to the queue:** 204 means done or nothing to do. 409 means another run has the document. 503 means a temporary error. The queue calls again a minute after anything but a 2xx, up to 30 times.
- **Attempts:** a document fails for good after 3, counted in `documents.index_attempts`. A crash counts as one.
- **Timestamp:** it is refreshed every minute while a document is worked on. A document whose timestamp is over 5 minutes old counts as abandoned.
- **Time limit:** after 25 minutes the indexer marks the document failed and exits, so Cloud Run starts a fresh copy. The queue's and Cloud Run's own limits are 30.

## Google Cloud

**Account setup.** Run once in Git Bash, from the repo root: `./infra/google/setup.sh`. It installs `gcloud` and `gh` if they're missing, then goes through the billing card, project, $8 Cloud Run cap, $10 alert, image storage, queue, service accounts, secrets and GitHub access. It can be stopped and run again, and offers the hosted values in `apps/api/.env` as defaults. Secret values go straight to Google and are never printed. It deploys nothing.

| Where | What |
| :--- | :--- |
| Google Secret Manager | `DATABASE_URL`, `R2_SECRET_ACCESS_KEY`, `OPENAI_API_KEY`, `VOYAGE_API_KEY`, `LANGFUSE_SECRET_KEY` for both services, `ANTHROPIC_API_KEY` for the API only |
| GitHub secrets, so the public logs hide them | `NEON_AUTH_BASE_URL`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_BUCKET_NAME`, `LANGFUSE_PUBLIC_KEY` |
| GitHub variables | `APP_URL`, `GLOBAL_DAILY_LIMIT_USD`, `LANGFUSE_BASE_URL`, `GCP_PROJECT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER` |

**Deploys.** `.github/workflows/deploy.yml` runs after the `api` and `web` jobs pass on a push to `main`. It builds both images, then deploys `tutormonkey-indexer` and `tutormonkey-api`. It is off until the GitHub variable `DEPLOY_TO_GOOGLE` is `true`. Apply new migrations before the merge.

- A changed Google secret, GitHub secret or GitHub variable takes effect with the next deploy.
- Google only accepts GitHub sign-ins from a push to `main` of this repository, checked by its numeric ID.

## Neon (console)

The database and sign-in both live in one Neon project. Neon Auth creates the `neon_auth` schema that `profiles` points at, so enable Neon Auth before applying migrations.

- Auth: add the web app's domain as a trusted domain, and enable email and Google sign-in.
- Google: for production, use your own Google OAuth client and add Neon Auth's callback URL to it.
- Email: configure a sender, or password reset codes won't arrive.
- Apply migrations with `uv run python -m migrate` in `apps/api`. If `apps/api/.env.local` exists, that targets the local database, so set `DATABASE_URL` to the hosted one in the shell first. It runs each new file in `db/migrations` in its own transaction against `DATABASE_URL` and records it in `schema_migrations`.

## Cloudflare R2

The browser uploads and downloads files directly, so the bucket CORS policy must allow the web app's origin:

- Allowed origins: the production web URL, plus `http://localhost:3000` for development.
- Allowed methods: `PUT`, `GET`, `HEAD`.
- Allowed headers: `Content-Type`, `If-None-Match`, `Range`.

The API talks to R2 from the server, so its own URL doesn't need to be listed.

## CI

`.github/workflows/ci.yml` runs on pull requests into `dev` and `main` and on pushes to them. Job `api`: ruff check, ruff format check, pytest against a pgvector Postgres service, docker build of the API and indexer images. Job `web`: lint, typecheck, test, build with placeholder `NEXT_PUBLIC_*`, Neon Auth and database values. These two use no secrets. A third job, `deploy`, is described under [Google Cloud](#google-cloud). To make them block merging, require the `api` and `web` checks under Settings → Branches for `dev` and `main`.
