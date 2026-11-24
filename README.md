# TutorMonkey

TutorMonkey is an AI-assisted document reader. The Next.js web app lives in `apps/web` and the FastAPI service in `apps/api`.

## Local setup

Use Node.js 24, pnpm 12.21.0, Python 3.12, and [uv](https://docs.astral.sh/uv/).

Create the local environment files once from the repository root. In PowerShell:

```powershell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env.local
```

On macOS or Linux, use `cp` in place of `Copy-Item`. Local environment files are ignored by Git. Step 1 requires no external services or credentials.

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

Open [TutorMonkey](http://127.0.0.1:3000). The home page should display **API is healthy.** The [FastAPI health endpoint](http://127.0.0.1:8000/health) should return `{"status":"ok"}`.

The **Library** link opens the dashboard at `/dashboard`. The **Theme** control follows your system by default and remembers a manual choice in your browser.

- `TUTORMONKEY_API_URL` is the server-side API origin used by Next.js. If you change the API port, update this URL in `apps/web/.env.local` and restart the web server.
- `TUTORMONKEY_API_DOCS_ENABLED` controls whether the API exposes its interactive docs and OpenAPI schema. It defaults to `true`.

## Verification

Run `uv run --locked python -m pytest` in `apps/api` to check the health endpoint and configuration validation. Run `pnpm build` in `apps/web` to type-check and build the web app. The build can run with the API stopped.

Run `pnpm test:e2e` in `apps/web` with Google Chrome installed to check keyboard navigation, the narrow dashboard layout, and theme persistence. Playwright starts the web app on port 3100.
