# TutorMonkey — Agent Instructions

TutorMonkey is a private document reader with AI chat over the open document and the user's whole library.
Read [docs/architecture.md](docs/architecture.md) before changing anything structural.
Read [docs/DESIGN.md](docs/DESIGN.md) before changing any UI in `apps/web`.

## Layout

- `apps/api` — FastAPI backend, Python, uv. One folder per feature under `app/features/`.
- `apps/web` — Next.js frontend, pnpm. Follows [bulletproof-react](https://github.com/alan2207/bulletproof-react) (`apps/nextjs-app`). See `apps/web/AGENTS.md`.
- `apps/api/evals` — `golden/` builds the golden set, `retrieval/` and `generation/` are the two evals, `common/` is shared by both, `data/` holds the corpus, golden files and results, `tests/` holds their unit tests.
- `supabase/migrations` — SQL schema.

## Code style (both apps)

1. One idea per line. Calls with more than about three arguments go one argument per line.
2. No nested ternaries, and no ternaries inside conditions. Use `if`.
3. Name intermediate values: `is_over_limit = spent >= limit` then `if is_over_limit:`.
4. Functions read top to bottom: the main flow first, helpers below it.
5. Plain names: `index_document`, `check_file`, `stream_reply`. No abbreviations.
6. No abstraction until there are two real uses.
7. No code comments or docstrings. Names and small functions carry the meaning.
8. Keep files under 200 lines, not counting blank lines. Tests are exempt. ESLint enforces this in `apps/web`.

## Backend rules

- `app/core/` is shared plumbing: config, database, auth, storage, tables, AI adapters, usage tracking. It never imports a feature.
- `app/features/<name>/` holds `router.py`, `service.py`, `schemas.py` and any helpers for that feature.
- A feature may read any table from `app/core/models.py`. It must never import another feature. Duplicating a small query is fine.
- No repository layer and no service classes. Services are plain functions that take `db: Session` and `user_id`.
- Services raise `HTTPException` with a message the user can read. There is no global error registry.
- Every LLM or embedding call goes through the adapters in `app/core/ai/`. Ollama (chat, embeddings, reranking) is only available when `ENVIRONMENT` is not `production`.
- Every private query is scoped to the signed-in user. Test cross-user access for every new endpoint.

## Working agreement

- Inspect the code and tests before changing them. Keep changes small and focused.
- Ask before changing architecture, adding dependencies, or touching the hosted database.
- Add or update tests with every behaviour change. Never weaken a test to make it pass.
- Report what you verified and what you did not.

## Git workflow

- `dev` is the working branch. `main` gets only bigger changes, merged from `dev` by the owner.
- Never commit to `dev` or `main`. Start each change on a new branch from an up-to-date `dev`, named `<type>/<short-topic>` (for example `fix/upload-size-check`, `feat/judge-eval`).
- When the change is done and lint and tests pass, commit, push the branch and open a pull request into `dev` with `gh pr create --base dev`, without asking first, exception for UI changes, *UI specific work agreements*
- The pull request says what changed, why, and what was and wasn't verified.
- Never merge pull requests or force-push. The owner reviews and merges.

## UI specific work agreements
- show mockup before touching components; five tweaks on a mockup cost far less than five commits
- **don't push during design iteration**, commit and open PR only after the user approves the look
- check in the browser once, at the end. Unit tests and typecheck are enough for small tweaks. Run the full stack and measure in the browser once the design is settled.

## Commands

Backend (in `apps/api`):

- `uv run uvicorn app.main:app --reload` — API on port 8000
- `uv run python -m app.features.indexing.worker` — indexing worker (run exactly one)
- `uv run pytest` — tests; needs a local Postgres with pgvector, see `apps/api/conftest.py`
- `uv run ruff check app tests evals` and `uv run ruff format app tests evals`
- `uv run python -m evals.retrieval --user <id>` then `uv run pytest evals/retrieval/test_gate.py` — retrieval eval and gate, see docs/suggestions/evals_and_obs.md

End-to-end testing: start the real dev stack with `preview_start` using the `api`, `worker` and `web` entries in `.claude/launch.json`, then drive the app at http://localhost:3000 in the browser pane (it must match `NEXT_PUBLIC_APP_URL`, or sign-in cookies land on the wrong host). Use the docker test database only for `uv run pytest`.
If a configured dev port (3000 for web, 8000 for api) is already taken when you need to test end to end, you may stop the process holding it and start the stack from your own checkout on that port. Do not test on a fallback port: sign-in cookies and OAuth callbacks only work on the configured ports.

Supabase CLI (repo root, no install needed): `npx supabase <command>`, for example `npx supabase migration new <name>`.

Frontend (in `apps/web`):

- `pnpm dev`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`
