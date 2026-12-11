# Formatted chat answers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render assistant answers and saved annotations as Markdown with KaTeX math.

**Architecture:** One shared `MarkdownContent` component in `apps/web/src/components/ui/` built on react-markdown, with element components styled from design tokens and a tested helper that rewrites `\(…\)` / `\[…\]` into remark-math's `$$` syntax. Chat and annotations both use it. The chat prompt asks the model for Markdown and those delimiters.

**Tech Stack:** react-markdown 10, remark-gfm 4, remark-math 6, rehype-katex 7, katex 0.19, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-chat-formatting-design.md`

## Global Constraints

- Only the five approved dependencies are added.
- No weight above 500. Sizes stay 14px (text-sm). Colors from tokens only.
- No `dangerouslySetInnerHTML`. No `<img>` ever rendered. Raw HTML never rendered.
- Links only for `http:` and `https:`; `target="_blank"`, `rel="noopener noreferrer"`, `title` = URL.
- Single `$` is never math (`singleDollarTextMath: false`).
- KaTeX `throwOnError: false`.
- Files under 200 non-blank lines; no comments; CLAUDE.md code style.

## Review Focus

- `\(` inside inline code or a fenced block must stay literal: test in Task 1.
- A reply cut off mid-math (`\(\mathbb R^`) must render without throwing: test in Task 2.
- A long display equation or wide table in the 441px panel must scroll inside itself, not widen the panel: checked in the browser in Task 4.
- `[[S1]]` markers inside a list item or bold still show as `[S1]`: test in Task 2.
- Escaped `\\(` (a literal backslash paren in prose) is rare; accept rewriting it.

---

### Task 1: Math delimiter helper

**Files:**
- Create: `apps/web/src/utils/math-delimiters.ts`
- Test: `apps/web/src/utils/__tests__/math-delimiters.test.ts`

**Interfaces:**
- Produces: `rewriteMathDelimiters(content: string): string`

- [ ] Tests: `\(x\)` → `$$x$$`; `\[x\]` → `\n$$\nx\n$$\n`; multi-line `\[` body kept; `` `\(x\)` `` unchanged; a fenced ```` ``` ```` block containing `\(x\)` unchanged; an unclosed `\(x` unchanged; `$5 and $10` unchanged.
- [ ] Run `pnpm test math-delimiters`, expect FAIL.
- [ ] Implement: split the content on fenced blocks and inline code spans, rewrite only the prose parts with two regexes.
- [ ] Run, expect PASS.

### Task 2: MarkdownContent component

**Files:**
- Create: `apps/web/src/components/ui/markdown-content.tsx`, `apps/web/src/components/ui/markdown-elements.tsx`
- Modify: `docs/DESIGN.md` (math fonts line, bold note)
- Test: `apps/web/src/components/ui/__tests__/markdown-content.test.tsx`

**Interfaces:**
- Consumes: `rewriteMathDelimiters`, `showCitationMarkers` from `@/utils/citations`
- Produces: `MarkdownContent({ content }: { content: string })`

- [ ] Install: `pnpm add react-markdown@^10.1.0 remark-gfm@^4.0.1 remark-math@^6.0.0 rehype-katex@^7.0.1 katex@^0.19.1`
- [ ] Tests: `**L**` renders a `<strong>`; `- a\n- b` renders 2 `listitem`s; `\(x^2\)` renders `.katex` and no `.katex-display`; `\[x\]` renders `.katex-display`; `costs $5 and $10` renders no `.katex`; `[[S1]]` inside `**…**` shows `[S1]`; `[a](https://x.test)` is a link with target `_blank` and rel `noopener noreferrer`; `[a](javascript:alert(1))` has no link role; `![alt](https://x.test/a.png)` renders no `img` and shows `alt`; `<b>hi</b>` shows the literal text; `\(\mathbb R^` renders without throwing; a `|a|b|` table renders a `table`.
- [ ] Run, expect FAIL.
- [ ] Implement per the spec's table. Element components live in `markdown-elements.tsx`; wide blocks (`pre`, `table`, `.katex-display`) wrap in `overflow-x-auto`. Import `katex/dist/katex.min.css` in `markdown-content.tsx`.
- [ ] Run tests, `pnpm lint`, `pnpm typecheck`; expect PASS.

### Task 3: Use it in chat and annotations

**Files:**
- Modify: `apps/web/src/features/chat/components/message-content.tsx`, `apps/web/src/features/annotations/components/annotations-list.tsx:103-105`

- [ ] Replace each `<p>` with `<MarkdownContent content={…} />`. Question bubbles in `message-list.tsx` are untouched.
- [ ] Run `pnpm test`, `pnpm lint`, `pnpm typecheck`; expect PASS.

### Task 4: Prompt line and end-to-end check

**Files:**
- Modify: `apps/api/app/features/chat/prompt.py`, `apps/api/tests/test_chat_evidence.py:77`, `apps/api/tests/test_tracing.py:136`

- [ ] Change the expected version in both tests to `chat-v3`, run them, expect FAIL.
- [ ] Add to `INSTRUCTIONS`: "Format answers in Markdown. Write inline math as \\(...\\) and display math as \\[...\\]; never use $ for math." Set `CHAT_PROMPT_VERSION = "chat-v3"`.
- [ ] `uv run pytest tests/test_chat_evidence.py tests/test_tracing.py` and `uv run ruff check app tests`; expect PASS.
- [ ] `pnpm build`; expect success.
- [ ] Start `api`, `worker`, `web` via preview_start, ask a math question in a document's chat, and confirm bold, math, lists, the scroll of wide math, and that saved annotations render. Screenshot.
