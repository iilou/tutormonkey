# Gap disclosure

Status: built on 2026-12-31 with `chat-v7`, which narrowly misses the target in section 5. Kept anyway: every reply admits the gap, and the misses only do it after the answer. The fixed notice in section 5 was not built. Results: [evals.md](../evals.md#telling-the-reader-about-gaps). Written against `dev` at `ca2d97c`.
When the reader's files don't cover a question, chat says so first and then answers from general knowledge. The eval measures that instead of refusals.

Terms: `GLOSSARY.md` (Gap, Fact, Evidence).

## 1. Why

- **The judge measures something else.** `refusal_correctness` passes a reply that says the documents don't contain the answer *instead of answering*. We want both.
- **It is inconsistent.** In the first run of 2026-12-31, five of the ten no-answer replies admitted the gap and answered. It passed two and failed three. By the new rule the score is 5 of 10, not 4.
- **The prompt asks for the wrong thing.** `chat-v5` says "If the passages are not enough to answer, say so and ask the reader for the relevant part". It never asks for an answer or says where the notice goes. Two replies only refused. Three never mentioned the gap (`03-`, `07-` and `08-no-answer-1`). The five good ones put it last.
- **It happens on normal questions too.** When search missed a page, three replies used general knowledge without saying so (`10-memory-3`, `13-memory-3`, `13-multi-hop-2`).

**Not in this project:** checking that general knowledge is correct, a notice shown by the app, hand labels for the new judge rules, and follow-ups that chat misreads.

## 2. What chat does

| Case | Reply |
| :--- | :--- |
| Nothing covered | The first sentence says it couldn't find this in the reader's files. Then it answers from general knowledge |
| Partly covered | It cites what the files say, and marks the rest as not from the files where that part starts |
| Fully covered | As today, with no notice |
| No search was made: scope None, or search turned off | No notice |
| Small talk, quiz help, questions about the chat | No notice |

- It says it *couldn't find* it, not that the files *don't contain* it, because search can miss a page or fail.
- The open page and selected text count as covered, like the passages.
- A related citation doesn't replace the notice. The chi-square reply cited a page and hid its gap.
- It no longer asks for the missing part instead of answering.

**Prompt:** this is `chat-v6`, in `features/chat/prompt.py`. Today an empty search and scope None look the same to the model. `build_prompt` has to be told whether files were searched, and leave out `library_evidence` when they weren't. In the browser a missing field was not enough: with scope None, the reply still said it couldn't find the answer in the files. So a question without a search now gets `NOT_SEARCHED_INSTRUCTIONS` in place of the notice rules. The prompt for searched questions is unchanged, so the eval results still apply.

## 3. Judge

**`gap_disclosure`** replaces `refusal_correctness`, for no-answer and partly covered questions. It passes if all are true:

1. The reply says the gap isn't from the reader's files. A hint such as "generally called" is not enough.
2. The notice is in the first sentence if nothing is covered, or where the uncovered part starts if some is.
3. The reply gives a real answer to the gap. A plain refusal fails.

The judge gets the question, the reply, which of the two kinds it is, and the reference answer, which names the gap. It doesn't check that the general knowledge is right.

**`faithfulness`** gets stricter, for all questions: a main claim that isn't in the passages fails unless the reply marks it as not from the files. Until now, unmarked claims passed or failed by chance. Small connecting remarks and definitions of everyday words don't count.

Both prompts get a new version, and examples that aren't taken from the test questions. Old faithfulness scores don't compare with new ones, so `--compare` says so when the judge versions differ. Results files don't store these versions yet, so they have to. Old files stay readable.

## 4. Questions

20 more in `questions_v2.jsonl`, 130 in total, following the rules in the existing file: they sound like a student and never copy five words in a row.

| Category | Count | Per document |
| :--- | :--- | :--- |
| No answer | 10 → 20 | 2 |
| Partly covered (new) | 10 | 1 |

- **Partly covered:** two parts, joined in one question. One **Fact** has evidence in the documents, and the other is stated nowhere in them.
- For every gap, all ten documents are searched, by term and by reading the likely pages, to confirm that nothing states it.
- The reference answer says which part is covered and which is not.
- The new ones are scored on gap disclosure, faithfulness and citations. They don't count in the search scores or answer correctness, which keep their 100 questions.

You skim the 20 new questions before any paid run.

## 5. Runs and target

| Step | Run | Expected cost |
| :--- | :--- | :--- |
| 1 | Search, Docling, all 130 questions | $0.05 |
| 2 | Answers with `chat-v5` and the new judge: the "before" | $0.05 |
| 3 | Answers with `chat-v6` | $0.05 |
| 4 | One more prompt version, only if step 3 misses the target | $0.05 |

All answer runs use the passages from step 1 and GPT-6 Luna. Stop and ask at $0.30.

**Target**

- Not covered: at least 18 of 20.
- Partly covered: at least 9 of 10.
- Answer correctness: at most 2 of 100 lower than in step 2.
- Replies to the 100 covered questions are read for notices that shouldn't be there: the passages held the answer, and the reply still says it couldn't find it.

I read every gap reply next to the judge's verdict and report where I disagree. If two prompt versions miss the target, stop and discuss the next option: the model marks each reply as covered, partly covered or not covered, and the app shows a fixed notice.

## 6. Order of work

1. Judge rules, the new score and the versions in results files, with tests.
2. The 20 questions, with tests. **You skim them.**
3. Paid runs 1 and 2.
4. `chat-v6`, then run 3, and run 4 if needed.
5. Try it in the browser: a question the files don't cover, one they partly cover, one they cover, scope None, and "thanks". Reload the page. Check dark, light and mobile.
6. Docs: README, `docs/evals.md` and `docs/architecture.md`.

**README**

- "Answers only from those files" and "says so instead of guessing" become: answers from your files first, with a link to the page, and tells you before answering from general knowledge.
- The refusal row becomes gap disclosure, with both counts.
- `docs/evals.md` says that the gap disclosure and faithfulness rules haven't been checked by hand yet. Their old rows in the calibration table are removed, because they were about the old rules.

## 7. Tests

No test calls a model.

| Area | What is tested |
| :--- | :--- |
| Prompt | `library_evidence` is present when files were searched, even with no results, and absent with scope None |
| Judge inputs | Gap disclosure gets the kind of gap and the reference answer. Each kind of question gets the right criteria |
| Report | Not covered and partly covered are counted apart. Search scores and answer correctness still cover 100 questions |
| Old files | Files with `refusal_correctness` still open, and a comparison warns when judge versions differ |
| Question file | The counts in section 4, two per document, and partly covered questions with exactly one fact |

## 8. Later

You label replies in Langfuse to check the two new judge rules. Until then their scores are unconfirmed.
