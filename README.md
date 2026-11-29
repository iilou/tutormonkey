# TutorMonkey

A private document reader with AI chat over the open document and your whole library.

- Architecture: [docs/architecture.md](docs/architecture.md)
- Contributor and agent guide: [AGENTS.md](AGENTS.md)

## Run it locally

1. Apply `supabase/migrations` to your Supabase project.
2. Backend: copy `apps/api/.env.example` to `apps/api/.env`, fill it in (values in `.env.local` override it), then in `apps/api` run
   `uv run uvicorn app.main:app --reload` and, in a second terminal, `uv run python -m app.features.indexing.worker`.
3. Frontend: copy `apps/web/.env.example` to `apps/web/.env.local`, fill it in, then in `apps/web` run `pnpm dev`.

With `ENVIRONMENT=development` the API uses local Ollama models (`qwen3:4b`, `llama3.2:3b`, `qwen3-embedding:0.6b`).
