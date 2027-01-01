# Developing locally

Development can run on its own database, sign-in and file storage, separate from the hosted ones. Model calls still use your API keys.

Create `apps/api/.env.local`:

```
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/tutormonkey
NEON_AUTH_BASE_URL=http://127.0.0.1:4000/neondb/auth
R2_ENDPOINT_URL=http://127.0.0.1:8333
R2_ACCESS_KEY_ID=local
R2_SECRET_ACCESS_KEY=local-only-secret
R2_BUCKET_NAME=tutormonkey-local
LANGFUSE_BASE_URL=http://localhost:3100
LANGFUSE_PUBLIC_KEY=pk-lf-local
LANGFUSE_SECRET_KEY=sk-lf-local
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

It starts Docker Desktop, the containers, a local Langfuse, local auth, the API, the worker and the web app, and skips whatever is already running. Its worker reads files with [Docling](evals.md#parsers), so the first start installs the `parsers` dependency group and the first upload downloads Docling's models. To use another parser, set `PDF_PARSER` and `SLIDES_PARSER` in the shell before starting. All logs, including emailed sign-in codes, appear in that terminal. Ctrl+C stops what it started, except the containers.

Local traces are at `http://localhost:3100`: sign in with `local@tutormonkey.test` and `local-langfuse`. The first start downloads about 1 GB, and Langfuse uses 1.5 to 3 GB of memory.
