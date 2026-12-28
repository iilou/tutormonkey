# Quiz agent

Status: v1 built on 2026-12-22, except the manual evals in §11, which are left for later. Written against `dev` at `adcd5fb`.
Partly replaced by [`quiz-in-chat.md`](quiz-in-chat.md) on 2026-12-25: how a quiz starts, where it lives and that it no longer ends. How questions are written, checked and graded still holds.

## 1. Goal

Quiz the reader on one document. The agent reads a few pages, asks one question about them, and checks the answer against those pages. It chooses between multiple choice and short answer.

It works when:

- "quiz me" starts a quiz on the whole document, and "quiz me on pages 400–520" never asks about any other page.
- "Give me multiple choice on pages 10–30" gives multiple choice.
- A "partial" verdict says which points were missing and links to the page for each.
- A document with nothing to ask about gets one plain message: "I don't have enough info to make a quiz."

## 2. Where the brief and the codebase differ

| Brief | Codebase | This spec |
| :--- | :--- | :--- |
| Reuse the existing kappa script | Deleted on 2026-12-17 (`04ce956`), and it only handled pass/fail labels | A small three-category κ in `evals/quiz/`, adapted from the deleted one (§11) |
| Validate pages against the page count | No page count is stored. Chunks know their page | Validate against the last page that has indexed text. No new column or backfill |
| Structured output | No chat adapter supports it | Add one optional field to `ChatRequest` and map it in the three adapters (§4). This changes shared core code |
| Agent tools | No tool calling anywhere in `core/ai` | The model replies with its decision as structured output, and code carries it out (§4) |
| Source chunk ids make a question re-askable | Re-indexing deletes and re-inserts chunks, so ids change | Each question stores a copy of its passages: chunk id, chunk index, location and text |
| Same evidence budget as chat | `MAX_EVIDENCE_CHARACTERS` (6,000) lives in `features/chat`, which other features can't import | Move it to core |
| Quiz Q&A stays out of `messages` | Conversation order and chat history are both built from `messages` | Conversation order also counts quiz questions. Chat can't see the quiz, so "why was that wrong?" typed in chat has no context |
| `/course/{id}` | The route is `/courses/[courseId]`, which already has a "Quizzes are coming" tab | Leave the tab alone in v1 |

**Changed from the original brief since:** multiple choice is in. Follow-up questions and "Quiz me on what I missed" are out. The course is looked up through the document, not copied. Responses are plain JSON, not SSE. The model, not page rules in code, decides what can't be quizzed.

## 3. Scope rules

| Source | Scope | Files |
| :--- | :--- | :--- |
| "quiz me", or the Quiz me button | Whole document | PDF, slides, text |
| "quiz me on pages 400–520" | Pages 400 to 520, inclusive | PDF |
| "Quiz this chapter" (phase 2) | The section's `start_page` to `end_page`, through the same path | PDF |

- Page numbers are the PDF's own, starting at 1: the numbers pdf.js shows and `chunks.location.page` stores.
- A bare "quiz me" is matched in code. Any other prompt goes to `parse_scope`, which finds the page range. Code then checks it:

| Case | Result |
| :--- | :--- |
| Start page below 1, or after the end page | 422 "Enter a page range like 400–520." |
| Start page after the last page with text | 422 "The text in this document ends on page 610." |
| End page after the last page with text | Shortened to that page, and the scope label shows it |
| Page range on slides or text | 422 "Page ranges only work for PDFs." |
| A topic or chapter name as the scope | 422 "I can quiz the whole document or a page range, like pages 400–520." |
| Document still being indexed | 409 "This document isn't indexed yet." |

- Other wishes in the prompt, such as "multiple choice", "make it hard" or "focus on definitions", are kept and passed to the question writer.
- The scope is fixed for the life of the quiz and always visible: "Quizzing: whole book" or "Quizzing: pages 400–520". Slides say "whole deck", text files "whole document".

## 4. Agent tools

| Tool | Model | Input | Output |
| :--- | :--- | :--- | :--- |
| `parse_scope` | reader's choice | The prompt | `kind`: `whole_document`, `page_range` or `unsupported`; `start_page`, `end_page` or null |
| `pick_passages` | none | Document, page range, chunks already used | 3 consecutive chunks from a random point in scope, or fewer if that's all there is |
| `write_question` | reader's choice | Passages, the reader's prompt, earlier questions in this quiz | `decision`: `ask`, `look_back`, `look_ahead` or `give_up`; for `ask`, a question (§5) |
| `add_passages` | none | Current passages and a direction | The same passages plus the neighbouring text |
| `grade_short_answer` | reader's choice | Question, key points, passages, answer | A mark per key point, and incorrect claims (§5) |
| `decide_verdict` | none | The question and the answer or marks | `correct`, `partial` or `incorrect` |

**The model's decision**

- `ask`: there is enough here for a question. The reader's prompt decides the kind first. If it doesn't say, use multiple choice for definitions and short answer for explanations. This is a rule in the `quiz-write` prompt, not code.
- `look_back` / `look_ahead`: this could work with the text before or after it.
- `give_up`: nothing here can be quizzed, such as a table of contents, an index, a bibliography or a title page.

**Structured output.** `ChatRequest` gains `output_schema: dict | None = None`, so chat and rewrite are unchanged. The mapping, checked against the installed SDK types:

| Adapter | Parameter |
| :--- | :--- |
| Anthropic | `output_config={"format": {"type": "json_schema", "schema": …}}` |
| OpenAI Responses | `text={"format": {"type": "json_schema", "name": …, "schema": …, "strict": True}}` |
| Ollama | `format=…` |

- Calls still go through `stream_chat`, which keeps tracing and token counts. The quiz collects the text, then parses it with Pydantic.
- Every property is required and nullable where needed, and objects set `additionalProperties: false`.
- Anthropic's schemas can't require "exactly 4" or "2 to 4" items, and may return enum values in a different case. Code checks both.
- A reply that hit the output limit counts as invalid.

**Models.** The model selected in the chat picker does everything: it reads the prompt, writes questions and grades short answers. If the reader switches models mid-quiz, the next call uses the new one, so a question can be written by one model and graded by another. Each question stores both (`model` and `grading_model`). Strictness can differ between models, so a κ result only covers the model it was measured on. Calls use `replace(model, thinking=False, max_output_tokens=…)`. `thinking` only affects OpenAI models; each Claude model has its own `anthropic_thinking` value.

**Prompts.** Versions start at `quiz-scope-v1`, `quiz-write-v1` and `quiz-grade-v1`. Passages, answers and the reader's prompt are sent as quoted JSON data. The reader's prompt can only affect the kind, difficulty and focus of questions.

## 5. Questions and verdicts

### Multiple choice

- Four different options and exactly one correct, plus a one-line explanation that cites a passage.
- Code shuffles the options, because models tend to favour certain positions.
- Code checks the answer, so there is no grading call. The verdict is `correct` or `incorrect`.

### Short answer

- 2–4 key points, each citing one passage. Code assigns the ids `K1`–`K4`.
- The grader marks each key point:
  - `full`: the answer states the point.
  - `partial`: the answer states some of it, or is too vague.
  - `missing`: the answer doesn't address it.
- Each mark has the words from the answer that earned it, and a one-line note on what was missing.
- It also lists incorrect claims with a correction. Only claims that contradict a passage count, not claims the passages don't mention.
- Code decides the verdict, first match wins:
  1. `incorrect`: every key point is missing, or an incorrect claim contradicts a key point.
  2. `correct`: every key point is full and there are no incorrect claims.
  3. `partial`: anything else.

### Checks

- A question with the wrong number of options or key points, repeated options, blank text, or a citation to a passage that wasn't sent is rejected and written again.
- A grade needs exactly one mark per key point. Otherwise grade once more, then fail.
- A quoted phrase must appear in the answer, ignoring case and spacing. If not, the mark stays and the phrase is dropped, so an invented quote is never shown.

### I don't know and Skip

- **I don't know** counts as `incorrect` with no model call, and shows the correct option or the key points with page links.
- **Skip** is for a bad question. It isn't counted and shows no answer.
- Either way, those chunks aren't used again in this quiz.

## 6. Flow

### Writing a question

1. `pick_passages` picks a random run of 3 consecutive chunks that are in scope and unused in this quiz. If no run of 3 is left, it tries 2, then 1.
2. `write_question` decides:
   - `ask`: check the question, save it and show it.
   - `look_back` or `look_ahead`: add about 1,200 characters from that side and ask again. That is one more chunk of dense text, or several slides.
   - `give_up`: mark these chunks as used and pick another place.
3. Looking around stops at the edge of the page range, at chunks already used, at the 6,000-character budget, or after 2 looks. The model is told which directions are left, and must then ask or give up.
4. A rejected reply is tried again on the same text. After two in a row, the chunks are marked used and another place is picked, if there is one.
5. One question gets at most 6 model calls, including rejected ones. Credit is checked before each.

### When there isn't enough

| When | What happens |
| :--- | :--- |
| No text at all, such as a blank slideshow | "I don't have enough info to make a quiz." No model call |
| No first question after 6 calls, or nothing left to try | The same message. No quiz or conversation is created |
| The same, later in a quiz | "I don't have enough info for another question." The quiz ends and shows its summary |

A failed model call is different: it shows the provider's message and a retry.

### Answering

1. Multiple choice is checked in code. A short answer goes to the grader with the stored passages, with no new retrieval.
2. The question row is updated in one write. If grading fails, nothing is saved and the answer stays in the text box.
3. The reader presses Next question. Questions don't depend on earlier verdicts.

A quiz has at most one open question. Asking for the next one while a question is open returns the open one, so a refresh costs nothing.

### Ending

The summary shows how many were correct, partial and incorrect, the question list, and what was missed with page links. Missed items are key points marked partial or missing, corrections, and the right option of missed multiple choice questions.

## 7. Data model

`db/migrations/20261222053130_quizzes.sql`.

```sql
create table public.quizzes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null,
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    document_id uuid not null references public.documents (id) on delete cascade,
    prompt text,
    start_page integer check (start_page >= 1),
    end_page integer,
    used_chunk_indexes integer[] not null default '{}',
    created_at timestamptz not null default clock_timestamp(),
    ended_at timestamptz,
    constraint quizzes_pages_check check (
        num_nonnulls(start_page, end_page) = 0
        or (num_nonnulls(start_page, end_page) = 2 and end_page >= start_page)
    )
);

create index quizzes_conversation_idx on public.quizzes (conversation_id, created_at);
create index quizzes_document_idx on public.quizzes (document_id);
create unique index quizzes_active_key on public.quizzes (conversation_id) where ended_at is null;

create table public.quiz_questions (
    id uuid primary key default gen_random_uuid(),
    quiz_id uuid not null references public.quizzes (id) on delete cascade,
    user_id uuid not null,
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    document_id uuid not null references public.documents (id) on delete cascade,
    position integer not null check (position >= 0),
    kind text not null check (kind in ('multiple_choice', 'short_answer')),
    question text not null,
    answer_key jsonb not null,
    passages jsonb not null check (jsonb_array_length(passages) >= 1),
    model text not null,
    prompt_version text not null,
    status text not null default 'open' check (status in ('open', 'answered', 'unknown', 'skipped')),
    answer text,
    feedback jsonb,
    verdict text check (verdict in ('correct', 'partial', 'incorrect')),
    grading_model text,
    grading_prompt_version text,
    created_at timestamptz not null default clock_timestamp(),
    closed_at timestamptz,
    constraint quiz_questions_closed_check check ((status = 'open') = (closed_at is null)),
    constraint quiz_questions_answer_check check ((status = 'answered') = (answer is not null)),
    constraint quiz_questions_graded_check check ((status in ('answered', 'unknown')) = (verdict is not null)),
    unique (quiz_id, position)
);

create index quiz_questions_conversation_idx on public.quiz_questions (conversation_id, created_at);
create index quiz_questions_document_idx on public.quiz_questions (document_id, created_at desc);
create unique index quiz_questions_open_key on public.quiz_questions (quiz_id) where status = 'open';
```

JSON shapes:

```
answer_key  multiple_choice  {"options": [{"id": "A", "text": "…"}], "correct_option_id": "C", "explanation": "…", "source_id": "S1"}
            short_answer     {"key_points": [{"id": "K1", "text": "…", "source_id": "S1"}]}
passages    [{"source_id": "S1", "chunk_id": "…", "chunk_index": 812, "location": {"kind": "pdf", "page": 401}, "text": "…"}]
feedback    short_answer     {"marks": [{"key_point_id": "K1", "mark": "partial", "answer_phrase": "…", "note": "…"}],
                              "incorrect_claims": [{"claim": "…", "correction": "…", "source_id": "S2", "contradicts_key_point_id": null}]}
```

- `answer` holds the option id or the typed text. `feedback` is null for multiple choice and "I don't know".
- `quizzes` is the session. A question holds everything needed to ask it again without it.
- **Courses:** no `course_id` is stored. A future course page joins `quiz_questions.document_id` to `documents.course_id`, so questions follow a document when it joins or changes course.
- Used chunks are tracked by `chunk_index`, not id, so re-indexing the same file mid-quiz doesn't bring them back.
- Deleting a conversation or document deletes its quizzes, including the copied text. Deleting a course keeps them.
- In `models.py`, `feedback` needs `JSONB(none_as_null=True)`, or SQLAlchemy stores an explicit `None` as JSON `null`.

## 8. API

A new slice, `apps/api/app/features/quizzes/`:

| File | Holds |
| :--- | :--- |
| `router.py`, `schemas.py` | Routes and shapes |
| `ai.py` | `QuizAiDependency`: chat provider and random source, overridden in tests like `get_chat_ai` |
| `service.py` | Start, end, list |
| `writing.py`, `answering.py` | The two flows in §6 |
| `scope.py`, `passages.py` | Page ranges; picking and adding passages |
| `questions.py`, `verdict.py`, `summary.py` | Rules with no database or model |
| `prompt.py`, `model_calls.py` | Prompts; one structured call with its usage row |

| Route | Body | Returns |
| :--- | :--- | :--- |
| `POST /documents/{document_id}/quizzes` | `model`, `conversation_id?`, and at most one of `prompt` or `pages: {start, end}` | 201 `QuizOut` with its first question |
| `POST /quizzes/{quiz_id}/questions` | `model` | `QuizOut` with the next question, or ended with a `notice` |
| `POST /quizzes/{quiz_id}/questions/{question_id}/answer` | `model`, and `answer`: an option id, up to 2,000 characters of text, or null for "I don't know" | `QuizQuestionOut` with its result |
| `POST /quizzes/{quiz_id}/questions/{question_id}/skip` | none | 204 |
| `POST /quizzes/{quiz_id}/end` | none | `QuizOut` with its summary |
| `GET /conversations/{conversation_id}/quizzes` | none | `list[QuizOut]`, oldest first |

- Everything is plain JSON. A quiz can't be shown word by word, and a grade is still saved if the reader closes the tab.
- "I don't have enough info to make a quiz." is a 409 from the first route.
- An open question is returned without its correct option, explanation, key points or passages, or the answer would sit in the browser's network tab.
- With no `conversation_id`, the API creates a conversation titled "Quiz: <document title>" from `display_name`, cut to 255 characters, once the first question exists.
- Starting a quiz ends any active one in that conversation.
- Every query is scoped to the user. Another user's quiz, question, document or conversation returns 404.
- 409 for an ended quiz or a closed question. Answering updates only `where status = 'open'`, so two tabs can't both write.
- As in chat, no database session is held during a model call.
- `MAX_EVIDENCE_CHARACTERS` and `estimate_tokens` move to core, now that two features use them.
- `last_activity_at` on conversations also considers the latest quiz question, in the list and after a rename.

## 9. UI

The quiz appears inside the Chat tab, in the open conversation. Components live in `features/quiz/`, which must be added to the ESLint `features` list. Features can't import each other, so `DocumentSidePanel` connects them, as it already does with `renderMessageAction`.

**Starting**

- A "Quiz me" button sits beside "New chat" and quizzes the whole document. It is disabled until the document is indexed.
- A chat message that starts with "quiz me" starts a quiz with that prompt. This is a text match in the browser. "Can you quiz me on this?" goes to chat as usual.
- "I don't have enough info to make a quiz." appears where chat notices do, and the typed prompt stays.

**Multiple choice**

```
┌──────────────────────────────────────────┐
│ Quizzing: pages 400–520        End quiz  │
├──────────────────────────────────────────┤
│ Question 2                               │
│ Where does the middle key go in a split? │
│                                          │
│ ( ) A  It is deleted                     │
│ (•) B  It moves up to the parent         │
│ ( ) C  It stays in the left node         │
│ ( ) D  It moves to the root              │
│                                          │
│ I don't know   Skip              Submit  │
└──────────────────────────────────────────┘
```

After Submit, the correct option is marked and the explanation appears with its page link.

**Short answer, after grading**

```
┌──────────────────────────────────────────┐
│ ◐ Partial                                │
│ ✓ Full     Splits keep the tree balanced │
│            "splits keep it even"   p 412 │
│ ◐ Partial  Splits move up to the parent  │
│            You didn't say which key      │
│            moves.                  p 413 │
│                                          │
│ Incorrect: "leaves can differ in depth"  │
│ All leaves are at the same depth.  p 412 │
│                                          │
│                           Next question  │
└──────────────────────────────────────────┘
```

- The scope line stays visible for the whole quiz.
- The quiz controls replace the chat box and keep the model picker, which sets the model for the next question or grade. The chat box returns when the quiz ends.
- Options are a keyboard-friendly radio group. Verdicts and marks use an icon and a word, never colour alone (`docs/DESIGN.md`).
- Citations use `CitationLink`, which opens the page and keeps the conversation. That link remounts the reader, so quiz state is always loaded from the server.
- Waiting shows "Writing a question…" or "Checking your answer…". Errors keep the typed answer and offer a retry.
- A finished quiz stays as a collapsed summary card, placed among the messages by its start time.

**Code changes in chat**

- The selected conversation id moves up from `ChatPanel` to `DocumentSidePanel`.
- `ChatPanel` accepts transcript cards (`id`, `created_at`, node) and an optional replacement for the chat box, which receives the selected model and the model picker.

**Phase 2.** Each PDF row in `ChapterList` gets a "Quiz this chapter" action that sends the section's pages as `pages`. The API doesn't change.

## 10. Cost and safety

- **Credit:** `find_credit_refusal(…, "llm", …)` runs before every model call, which covers the user's credit and the global daily limit. A refusal is a 429.
- **Usage:** every call is recorded before the next one, including looks, give-ups and rejected replies. It uses the kind `chat`, as query rewriting does, so `ai_usage` doesn't change.
- **Rate limit:** starting, asking for a question and answering share chat's bucket, `rate_limit("chat", "chat_requests_per_minute", 60)`.
- **Rough cost:** a short-answer question with its grading is about $0.001 with Haiku 5.5 or Luna, and $0.02 with Sonnet 5.5 or Sol. Multiple choice skips the grading call. Looking around and giving up add calls, up to 6. These are estimates from the prices in `models.py`, not measurements.
- **Tracing:** root spans `quiz-question` and `quiz-grade`, grouped by user and conversation, with `propagate_attributes(tags=["quiz"])`. Metadata holds the quiz id, question id, scope, kind, each decision and the verdict.
- **Privacy:** answers and passages reach Langfuse, as chat text already does. The privacy policy still open in `docs/architecture.md` must cover both.

## 11. Evals

### CI, no model calls

| Test | Proves |
| :--- | :--- |
| Scope | Across many random seeds, every passage is inside the page range, including after looking back and ahead, and none repeats |
| Decisions | Looking adds the right side and stops at each limit. Giving up moves elsewhere. The 6-call cap holds |
| Not enough info | A blank deck gives the message with no model call. Giving up everywhere gives the message and saves nothing |
| Questions | Wrong option or key point counts, repeated options and unknown citations are never saved |
| Verdict | Every rule in §5, plus multiple choice, "I don't know" and Skip |
| Hidden answers | An open question never includes its answer key or passages |
| Access and spending | Another user gets 404 on every route. Calls stop at the credit limit |
| Re-indexing | A question can be graded after its chunks are replaced |

These prove that code handles whatever the model returns, not that the model decides well. The manual run covers that.

### Manual (not built yet)

**Groundedness:** `uv run python -m evals.quiz groundedness <model> --user <id>`

- Writes 40 questions from the eval library and asks the existing judge whether each key point or correct option is supported by its cited passage.
- It reuses the `citation_correctness` criterion unchanged. For multiple choice, the judged text is the question with its correct answer.
- Reports the share supported with a bootstrap interval, plus how often the model looked around, gave up or returned an invalid question. The $2 cap matches the generation eval.
- That judge was calibrated on chat answers (κ 0.80 for this criterion). Read about 20 of its verdicts by hand before trusting the number.

**Grading agreement:** `uv run python -m evals.quiz export <model>` and `… agreement <file>`

1. `export` writes about 40 short answers graded by that one model to JSONL, without its marks. Start with the model people use most, and repeat for others if you want a number for them.
2. You mark each key point, and whether there is an incorrect claim and if it contradicts a key point.
3. `agreement` derives your verdict with the same rule and prints κ for marks and for verdicts, with intervals that resample whole answers.

Target: κ ≥ 0.6 on both. Aim for roughly a third each of correct, partial and incorrect answers, because the first judge calibration came out near 0 when there were almost no failures. With only 40 verdicts, treat the verdict κ as a rough check.

Per the repo rule, `evals/quiz/` shares no code with the other evals. There are no evals for difficulty, diversity or topic coverage.

## 12. Out of scope for v1

- Follow-up questions and re-quizzing what was missed
- The course redo page, and changes to the "Quizzes" tab
- Disputing or changing a grade
- Topic scopes ("quiz me on photosynthesis"), topic maps and difficulty levels
- Spaced repetition
- Slides or text files by section or range (whole-file quizzes work)
- Printed page numbers and page labels
- Chat answering questions about a quiz

## 13. Build order

Each step can be merged on its own, with its tests.

1. **Structured output:** `output_schema` in the three adapters, plus the constants moved to core. Try one real call per provider.
2. **Rules:** page ranges, picking and adding passages, question checks and verdicts.
3. **Tables:** the migration and models. Running it on the hosted database is your call.
4. **Quiz API:** multiple choice first, since it needs no grader, then short answer.
5. **UI:** the chat panel changes first, then the quiz components.
6. **Manual evals:** groundedness, then agreement once there are 40 real short answers.
7. **Docs:** `docs/architecture.md` and the README.
8. **Phase 2:** "Quiz this chapter".

## 14. Open questions

Each has a default, so none blocks the build.

1. **May looking around leave the page range?** Default: no. "Pages 400–520" stays exact, so a one-page range with too little text gets the "not enough info" message.
2. **Are 6 calls and 2 looks the right limits?** They are starting guesses. Check them in the groundedness run. A book with a long index may need more tries.
