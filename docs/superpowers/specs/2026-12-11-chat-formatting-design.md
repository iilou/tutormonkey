# Formatted chat answers

## Intent

Assistant answers arrive as Markdown with LaTeX math (`**bold**`, `\(L\)`, lists), but the chat shows the raw syntax. Readers should see answers formatted the way ChatGPT shows them: bold, math, lists, tables, code. Saved annotations are saved answers, so they get the same formatting.

## Goals

- Assistant answers in chat render Markdown and math, both finished and while streaming.
- Saved annotations in the Annotations tab render the same way.
- The rendering follows DESIGN.md, with two approved exceptions (below).

## Non-goals

- The reader's own question bubbles stay plain text.
- No syntax highlighting, no Mermaid, no copy-code buttons.
- No change to how answers or annotations are stored. Storage stays raw Markdown.

## Anti-goals

- Anything in an answer that loads a remote resource by itself (images, raw HTML). A library document could inject it, so it is a data leak.
- Red KaTeX error boxes while math is still streaming in.
- Single `$` treated as math, which mangles prices ("$5 and $10").

## Decisions (made with the owner)

| Element | Rendering |
|---|---|
| Body text | 14px, 400, `--text-secondary`, 12px between blocks. **Changes the current `text-fg` to `text-fg-secondary`.** |
| Bold | 500, `--text-primary` |
| Italic | italic, inherits color |
| Lists | real markers in `--text-muted`, nested lists indented 20px, 4px between items |
| Headings h1 to h6 | all 14px, 500, `--text-primary`, tracking -0.01em |
| Inline math | `\(…\)` and inline `$$…$$`, KaTeX, inherits text color |
| Display math | `\[…\]` and block `$$…$$`, own line, scrolls sideways when too wide |
| Single `$` | plain text, never math |
| Inline code | Geist, `--surface-subtle` fill, 4px radius, 4px horizontal padding |
| Code block | Geist, `--surface-subtle` fill, 4px radius, 8px/12px padding, `white-space: pre`, scrolls sideways |
| Blockquote | 1px `--border-default` left line, 12px indent, `--text-muted` |
| Table | hairline grid in `--border-default`, 0 radius, scrolls sideways |
| Horizontal rule | 1px `--border-faint` |
| Links | http and https only: underlined, `--text-primary`, `--text-hover` on hover, new tab, `noopener noreferrer`, full URL as `title`. Any other scheme renders as plain text. |
| Images | never loaded; alt text shown as plain text |
| Raw HTML | never rendered; shown as text |
| Citations `[[S1]]` | shown as `[S1]` text, as today |
| Streaming | formatted live; an unclosed marker shows raw until it closes; half-written math shows its raw source |

DESIGN.md exceptions approved: bold uses weight 500 (not 600+), and math uses KaTeX's own fonts. DESIGN.md gets one line: "Math uses KaTeX's own fonts; nothing else may." Code stays in Geist, so the no-monospace rule holds.

## Approaches

- **A. react-markdown with remark-gfm, remark-math, rehype-katex and katex. Chosen.** Renders to React elements without `dangerouslySetInnerHTML`, ignores raw HTML by default, and maps each element to a small component styled with tokens. Costs five dependencies (approved: react-markdown 10, remark-gfm 4, remark-math 6, rehype-katex 7, katex 0.19) and a full re-parse per streamed chunk, which is fine at chat length.
- B. markdown-it with DOMPurify and KaTeX. Rejected: safety rests on sanitizer config, and styling moves into global CSS selectors.
- C. Streamdown. Rejected: bundles monospace Shiki highlighting, Mermaid and its own look, which fight DESIGN.md.

## The how

- A shared `MarkdownContent` component in `src/components/ui/`, used by `features/chat` (`message-content.tsx`) and `features/annotations` (`annotations-list.tsx`). Features never import each other, so it must be shared.
- A small tested helper rewrites `\(…\)` to inline `$$…$$` and `\[…\]` to block `$$…$$` before parsing, skipping inline code and code blocks. remark-math runs with `singleDollarTextMath: false`.
- rehype-katex runs with `throwOnError: false` and `errorColor` unset or inheriting, so broken or partial math shows as source rather than a red error.
- Citation markers keep going through `showCitationMarkers`.
- Backend: one line in `INSTRUCTIONS` in `apps/api/app/features/chat/prompt.py` asks for Markdown and `\(…\)` / `\[…\]` math, and `CHAT_PROMPT_VERSION` becomes `chat-v3`.

## Must not change

- Citation chips, the "Save as annotation" action, the message meta row, and the user question bubble.
- The `max-w-[65ch]` reading width.
- Stored message and annotation content.

## Left to the builder

- Where the KaTeX stylesheet is imported, and whether its fonts need any Next config.
- Splitting the element components across files to stay under 200 lines.
- Exact test cases, which must cover: bold, lists, inline and display math in both delimiter styles, single `$` staying plain, code spans not being rewritten, `javascript:` links being inert, images not rendering an `<img>`, raw HTML showing as text, and partial streaming input not throwing.
