# Deploying TutorMonkey

Two processes, the Next.js web app and the FastAPI API, plus an AWS stack for indexing: an SQS queue, its dead-letter queue and three Lambdas (index, dead letters, sweeper) built from `apps/api/Dockerfile.lambda`.

## Web (`apps/web`)

- `NEXT_PUBLIC_*` values are built into the browser bundle by `pnpm build`. Build the image with the production values; changing them later needs a rebuild.
- `NEXT_PUBLIC_API_URL` is the public https URL of the API. `NEXT_PUBLIC_APP_URL` is the public https URL of the web app.
- `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (at least 32 random characters) and `DATABASE_URL` are read at runtime on the server only.
- Start with `pnpm start`. It listens on all interfaces; set `PORT` if the host needs another port.

## API (`apps/api`)

- Image: `docker build --tag tutormonkey-api apps/api`. It runs as a non-root user, holds no secrets, and takes every setting from the environment at runtime.
- API: the image's default command, uvicorn with one process on `$PORT` (8000 if unset) and proxy headers on. Point the host's health check at `/health`.
- `ENVIRONMENT=production` (the default). `API_DOCS_ENABLED` defaults to false.
- Indexing: set `INDEXING_QUEUE_URL` (the stack's `IndexQueueUrl` output), `AWS_REGION=us-east-2`, and `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` of the stack's `ApiQueueUser`. The API refuses to start in production without `INDEXING_QUEUE_URL`. A failed send is logged and the sweeper picks the document up.
- `APP_URL` must equal the web app's origin exactly (https, no trailing slash). It is the only CORS origin the API allows.
- `DATABASE_URL` is Neon's pooled connection string (the `-pooler` host). Prepared statements are already off for it in `core/db.py`. `NEON_AUTH_BASE_URL` is the Neon Auth URL from the Neon console; the API reads its JWKS from there.
- Set `GLOBAL_DAILY_LIMIT_USD` above 0. It caps the AI spend of all users together per UTC day. At 0, paid chat models are hidden, indexing fails and reranking is skipped, and the API logs a warning on start-up.
- Enable the `pg_cron` extension on the Neon branch before running the baseline migration. It schedules `refill_credits()` at midnight UTC, which adds $0.20 to each user's chat and indexing credit, up to $1.40. Cron jobs only run while the compute is awake, so turn off scale-to-zero or a refill can be skipped.
- Set a monthly spending limit at OpenAI, Anthropic and Voyage too; the daily caps are checked before spending, so parallel requests can go past them.
- The rate limits are counted in memory per API process. With more than one API instance each counts separately.

## Indexing on AWS (`infra/indexing`)

Needs the AWS CLI, SAM CLI and Docker, with AWS credentials for the account. Everything lives in `us-east-2`, next to the Neon compute. The Lambdas run outside a VPC, so they reach Neon, R2, Voyage and Langfuse without a NAT gateway.

1. Once: create the image repository with `aws cloudformation deploy --region us-east-2 --stack-name tutormonkey-indexing-ecr --template-file infra/indexing/ecr.yaml`, then read its `RepositoryUri` output. Its lifecycle rule keeps the newest 9 images, enough for 3 deploys of 3 functions; Lambda needs the image it runs to stay in ECR.
2. First switch from the old worker only: stop the worker process before anything else. On start it re-queues every `processing` document, which would undo Lambda claims.
3. Apply new migrations to the hosted database, as in [Neon](#neon-console).
4. Copy `infra/indexing/samconfig.toml` to `infra/indexing/samconfig.local.toml` (gitignored) and add `parameter_overrides` under `[default.deploy.parameters]`, listing `DatabaseUrl`, `NeonAuthBaseUrl`, `R2AccountId`, `R2AccessKeyId`, `R2SecretAccessKey`, `R2BucketName`, `VoyageApiKey`, `LangfusePublicKey`, `LangfuseSecretKey`, `LangfuseBaseUrl` and `GlobalDailyLimitUsd`. The secret ones are `NoEcho` and end up as encrypted Lambda environment variables.
5. In `infra/indexing`: `sam build --use-buildkit` (without BuildKit, Docker Desktop's containerd image store fails the image export), then `sam deploy --config-file samconfig.local.toml --image-repository <RepositoryUri>`. It shows the change set before applying it.
6. Once: `aws iam create-access-key --user-name <ApiQueueUserName output>` and set the API's indexing variables (see the API section). That user may only send messages to the index queue.

How it runs:

- The index Lambda: arm64, 1536 MB, 5-minute timeout, one message per invocation, at most 5 at once. The queue's visibility timeout is 30 minutes. After 3 receives a message moves to the dead-letter queue, which keeps it 14 days.
- Transient errors put the document back to `queued` and retry after 60 seconds. A document fails for good after 3 attempts, counted in `documents.index_attempts`.
- The sweeper runs every 5 minutes. It re-sends documents `queued` for more than 2 minutes and `processing` for more than 5, at most 100 per run. It has no reserved concurrency: a new account's limit of 10 concurrent executions leaves nothing to reserve, since AWS keeps 10 unreserved. Two overlapping sweeps are harmless, because each locks its rows with `skip locked`.
- At most 8 functions run at once (5 index, 2 dead letters, 1 sweep), so the stack fits in a limit of 10. Requesting a higher limit in Service Quotas (Lambda, "Concurrent executions") is free and gives headroom.
- Logs are in CloudWatch under each function's log group. Messages piling up in the dead-letter queue mean documents are failing repeatedly.

## Google Cloud (being set up)

Replaces Railway and the AWS stack once the switch in [the plan](specs/google-cloud-hosting.md) is done. Until then the sections above are what runs.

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

`.github/workflows/ci.yml` runs on pull requests into `dev` and `main` and on pushes to them. Job `api`: ruff check, ruff format check, pytest against a pgvector Postgres service, docker build of the API image and of the arm64 Lambda image (through QEMU). Job `web`: lint, typecheck, test, build with placeholder `NEXT_PUBLIC_*`, Neon Auth and database values. These two use no secrets. A third job, `deploy`, is described under [Google Cloud](#google-cloud-being-set-up). To make them block merging, require the `api` and `web` checks under Settings → Branches for `dev` and `main`.
