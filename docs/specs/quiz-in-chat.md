# Quiz in chat

Status: built on 2026-12-25. The intent eval ran once, on GPT-6 Luna with `understand-v1`: 41 of 42 messages read right. `understand-v2` fixes the miss, "another quiz please". Written against `dev` at `f7a37de`.
Changes how a quiz starts, where it lives and what chat knows about it. Replaces §3, §9 and the start and end parts of §6 to §8 in `quiz-agent.md`. How questions are written, checked and graded stays as described there.

## 1. Goal

- A chat message is the only way to start a quiz, in any wording.
- The quiz is an addon under a normal saved reply. The chat box stays free.
- The reader can ask about the quiz while taking it, and the AI knows what they mean.
- Questions keep coming on demand, under the same limits as today.

## 2. Decisions

| Decision | Choice |
| :--- | :--- |
| Trigger | The model detects a quiz request in the call that already rewrites the search query |
| Reply | "Quiz me" gets a one-line intro. "Explain B-trees, then quiz me" gets a full cited answer. The quiz goes below either |
| Many quizzes | Each stays playable in its own reply |
| Layout | One card, one question at a time, back and forward to review |
| Ending | None. The score is always shown, and "What you missed" opens at any time |
| Next question | Written when the reader presses Next question |
| Source | Always the open document, whatever the scope picker says |
| Topics | Supported through the existing hybrid search |
| Help on an open question | Hints by default, the answer only when plainly asked for |
| Hint button | None. Chat covers it |
| Way back | "Back to quiz" above the chat box when an open question is out of view |
| Creation | Chat saves a request, the card asks the quiz API to fulfil it (ADR 0001) |
| Old quizzes | Attached to messages by the migration |

**Limits that don't change:** 6 model calls and 2 looks per question, 6,000 characters of passages, 2 grading tries, a credit check before each quiz call, chat's shared limit on requests per minute, one open question per quiz.

## 3. Flow

1. The reader sends a message. Chat saves it, as today.
2. `understand_message` replaces `rewrite_query`. It is one structured call that returns:

   | Field | Meaning |
   | :--- | :--- |
   | `search_query` | What rewriting returns today |
   | `wants_quiz` | The reader asks for a new quiz. False for questions about a quiz, answers typed in chat, and "next question" |
   | `other_request` | The message without its quiz part, if it asks for something else too. Null otherwise |
   | `start_page`, `end_page` | A page range. "This page" uses the reader's page, which chat already receives |
   | `topic` | A topic, with "that" and "this" resolved from the conversation or the selected text |

3. Chat replies:
   - **Quiz only:** code writes the intro, such as "Here's a quiz on pages 10–30." No search and no reply call.
   - **Quiz and an answer:** the normal reply to `other_request`. The chat model never sees the quiz part, because it tends to write a quiz of its own or to refuse one.
   - **Document not indexed:** the reply says so, with no quiz request.
4. The reply is saved with its `quiz_request`. A stopped or failed reply gets none.
5. When the stream's `done` event says the reply has a quiz request, the page calls `PUT /messages/{id}/quiz`. The card shows "Writing a question…".
6. Answer, I don't know, Skip and Next question work as today, inside the card.

If `understand_message` fails, chat answers the raw question as it does now, without a quiz. It now also runs in blind scope and with library search turned off, which skip the rewrite today: one more small call there.

The old `quiz-scope` prompt goes away, because `understand_message` finds the range. So a typical quiz start makes no more model calls than today.

### When the first question isn't there

| Case | Card shows |
| :--- | :--- |
| Provider error, rate limit or no credit | The usual notification, and "Start quiz" to try again |
| Reloaded or closed while writing | The quiz if the server finished, otherwise "Start quiz" |
| An old conversation with an unfulfilled request is opened | "Start quiz". Opening a page never spends credit |
| Range outside the document | "The text in this document ends on page 610." No retry |
| Nothing to ask about | "I don't have enough info to make a quiz." Saved, so a reload doesn't pay to find out again |

## 4. Data

One migration:

- `messages.quiz_request jsonb`, null for most: `{"start_page", "end_page", "topic", "prompt"}`. `prompt` is the reader's message, which still steers kind, difficulty and focus.
- `quizzes.message_id`, unique, not null, `on delete cascade`.
- `quizzes.topic text` and `quizzes.topic_chunk_indexes integer[]`, best match first. Both null without a topic.
- `quizzes.ended_at` becomes `exhausted_at`: set only when nothing is left to ask. It blocks new questions and nothing else.
- Drop `quizzes_active_key`. The one-open-question index stays.

**Old quizzes:** each gets a user message (its prompt, or "Quiz me") and a reply ("Here's a quiz on …") at the quiz's original time. `exhausted_at` starts null, so they can be continued. If one had really run out, the next press finds that out again.

Applying it to the hosted database is a separate step that needs your go-ahead. The migration and the new API must go out together, since v1 code can't write to the new tables.

## 5. Backend

**`core/search/`**: `search.py`, `keyword_search.py`, `rerank.py`, `retrieval.py` and `LibraryPassage` move out of `features/chat`. Chat, quizzes and evals import from there. No behaviour change.

**Chat**

| File | Change |
| :--- | :--- |
| `understand.py` | Replaces `rewrite.py` |
| `quiz_request.py` | Turns the result into a stored request and the intro line |
| `quiz_context.py` | Loads what chat knows about the quiz (below) |
| `prompt.py` | `chat-v5`: quiz context, the hint rule, no quiz questions of its own, "a quiz follows" |
| `service.py` | At 186 lines, so the reply paths split into their own file |

**What chat knows:** the most recently used quiz in the conversation, up to its last 5 questions: text, options, right answer or key points, the reader's answer and verdict, plus the passages of the newest question. `understand_message` gets the newest question too, so "why was B wrong?" becomes a real search query. Quiz passages aren't citable, so citations still come from search. An answer typed in chat is discussed, not graded.

**Quizzes**

| Route | Change |
| :--- | :--- |
| `PUT /messages/{message_id}/quiz` | New. Body `model`. Creates the quiz with its first question, or returns the existing one |
| `POST /quizzes/{id}/questions` | Unchanged, but 409 only once exhausted |
| `POST …/answer`, `POST …/skip` | No longer blocked by an ended quiz |
| `GET /conversations/{id}/quizzes` | Same route. `QuizOut` gains `message_id`, `topic` and `exhausted_at`. The summary is always filled in |
| `POST /documents/{id}/quizzes`, `POST /quizzes/{id}/end` | Removed |

- **Topic quizzes:** search the document once for the 15 best chunks, inside the page range if there is one. Each question starts from the best unused match instead of a random place, and may still look around it. Search always returns something, so the writer is told the topic and gives up on passages that don't cover it.
- **Slides:** ranges work on decks too. Today they are refused, which would make "quiz me on this slide" fail.
- **`GET /conversations/{id}/messages`** gains `has_quiz` and `is_quiz_intro`.

## 6. Frontend

```
You   Can you test me on pages 10 to 30?

AI    Here's a quiz on pages 10–30.
      ┌────────────────────────────────────┐
      │ Pages 10–30               ‹ 3/3 ›  │
      │ Where does the middle key go       │
      │ in a split?                        │
      │ ( ) A  It is deleted               │
      │ (•) B  Up to the parent            │
      │ ( ) C  The left node               │
      │ ( ) D  The root                    │
      │ I don't know   Skip        Submit  │
      │ 1 correct · 0 partial · 1 incorrect│
      │                    What you missed │
      └────────────────────────────────────┘

You   Give me a hint
AI    Think about which node has to know about both halves…

      [ Back to quiz ]
┌──────────────────────────────────────────┐
│ Ask about this document…                 │
└──────────────────────────────────────────┘
```

- **Chat** gets one slot, `renderMessageAddon(message, model)`, beside the existing `renderMessageAction`. It knows nothing about quizzes.
- **Quiz** gets `QuizCard`, made of a pager, `AnswerForm`, `QuestionResult` and a score line with the missed list.
- **`DocumentChat`** joins them by `message_id` and starts the quiz from the `done` event, not from an effect.
- The chat picker's model writes and grades, as today. The picker leaves the card.
- Card actions and chat replies run at the same time. Neither disables the other.
- The card never takes focus from the chat box. Focus moves only after an action in the card.
- A half-typed answer survives paging back and forth and new chat messages.
- "Back to quiz" goes to the newest quiz while its question is open. If its reply isn't loaded yet, earlier messages load first.
- The transcript is anchored to the bottom, so a card that changes height can jump. Pressing Submit or Next question must not move the card's top edge.
- The save-as-annotation button is hidden on intro-only replies.

**Removed:** the Quiz me button, `quiz-request.ts`, transcript cards and `transcript.ts`, the replaceable chat box, `QuizComposer`, `QuizSummaryCard`, `start-quiz.ts`, `end-quiz.ts`.

**Reference:** ChatGPT's quiz card, using our tokens and components. `docs/DESIGN.md` asks for the real thing open in the browser, which may need you to sign in or send a screenshot.

## 7. Tests

| Area | Proves |
| :--- | :--- |
| Detection | Every combination of quiz and answer gives the right reply and stored request. A failed call still answers |
| Creation | Calling twice, or from two tabs, gives one quiz. "Not enough info" is saved and not paid for twice |
| Access | Another user gets 404 on the new route, and chat never loads their quiz |
| Hidden answers | An open question's key never reaches the browser through the quiz or message routes |
| Many quizzes | Two in one conversation can both be answered |
| Topics and slides | Only matching chunks are used, best first, inside the range, until they run out |
| Limits | The 6-call cap, credit refusals and the rate limit still hold on the new route |
| Migration | Old quizzes get messages in the right order |
| Web | Chat works mid-quiz, drafts survive paging, opening an old request sends nothing, Back to quiz appears and scrolls |
| Layout | Long options and long words don't overflow the card at mobile width |

**Intent eval**, `evals/intent/`: about 40 labelled messages, including "what was on the last quiz?", "B", "next question" and "explain this then test me". Scores quiz or not, answer or not, pages and topic, and lists search queries for reading by hand. Costs cents per model. You approve each run.

## 8. Build order

Each step is one commit that passes every check.

1. Move search to `core/search`.
2. Migration, models and quiz API: creation by message, no end, many quizzes, slides. The current UI breaks from here until step 5, so nothing goes to `main` before then.
3. Topic quizzes.
4. Chat: `understand_message`, the intro, the stored request, then quiz context.
5. Web: the addon slot, `QuizCard`, Back to quiz, and removing the old UI.
6. Intent eval, and prompt fixes from its first run.
7. Browser pass on the local stack: dark, light, mobile, the failure paths and a reload. Then `docs/architecture.md`, the README and `quiz-agent.md`.

## 9. Risks

- **Wrong guesses.** A missed request gets a plain answer; a false one adds an unwanted quiz and costs one question. The eval measures both.
- **Search quality.** One call now does two jobs, so rewrites could get worse. The eval lists them, but there is no baseline score today.
- **The model gives answers away** despite the hint rule. The key is in its prompt, so this can't be fully prevented. Accepted, since the reader may ask for the answer anyway.

## 10. Out of scope

Course and library quizzes, chapter ranges by name (they run as topics), a hint button, preparing questions ahead, grading answers typed in chat, spaced repetition.
