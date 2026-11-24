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
