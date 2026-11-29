<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## TutorMonkey frontend

The structure mirrors bulletproof-react's `apps/nextjs-app`.

- `src/app/` — routes, layouts and `provider.tsx`. Pages compose features. When a page needs several features together, the glue lives in that route's `_components/` folder (for example `app/documents/[documentId]/_components/`).
- `src/features/<name>/` — `api/`, `components/`, and only if needed `hooks/`, `utils/`, `__tests__/`.
- `src/components/` — shared UI (`ui/`), layouts (`layouts/`) and error fallbacks (`errors/`).
- `src/config/` — `env.ts` (zod-checked environment) and `paths.ts` (every route URL).
- `src/lib/` — `api-client.ts`, `react-query.ts`, Supabase clients and server-side auth.
- `src/types/api.ts` — shapes returned by the API. `src/utils/` — small shared helpers.
- `src/testing/` — Vitest setup, MSW handlers and render helpers.

## Rules

- Features never import each other, and shared folders never import features or `app`. ESLint enforces this (`import/no-restricted-paths`). Add new features to the `features` list in `eslint.config.mjs`.
- One file per API operation in `features/<name>/api/`. Each exports the fetcher, its query options (for reads), and a `use...` hook, like bulletproof's `features/discussions/api/*.ts`.
- The browser calls FastAPI directly through `lib/api-client.ts`, which adds the Supabase access token. There are no proxy Route Handlers. The only Route Handler is `app/auth/callback`.
- Server Components only check the session (`lib/auth.ts`) and render client features. Data loading happens in React Query hooks.
- Forms use react-hook-form with a zod schema.
- No barrel `index.ts` files.
- Follow `docs/DESIGN.md`. Build UI from the primitives in `src/components/ui` (Button, Input, Grid/Cell, Modal, Menu, Tabs) and the color tokens in `globals.css`; icons come from `lucide-react`.

## Checks

Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`. The build and type generation read the `NEXT_PUBLIC_*` variables from `.env.local` (see `.env.example`).
