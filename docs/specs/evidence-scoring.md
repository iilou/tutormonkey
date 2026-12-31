# Evidence scoring for retrieval

Status: built on 2026-12-31, against `dev` at `e7deea7`. The user's spot-check of 20 questions is still open.
Replaced "page found" in `evals.chat` with Hit@5, MRR, precision@5 and nDCG@5, scored on the quotes and figures a question needs. Changed sections 3, 4 and 6 of [Hard evals and swappable parsers](hard-evals-and-indexing.md).

Terms: `GLOSSARY.md` (Page, Figure, Fact, Evidence). Decision: [ADR 0008](../adr/0008-evals-score-evidence-not-pages.md).

## 1. Why

Several passages often come from one page: in the latest Docling run, 71 of 100 questions got two or more from the same right page. Page scoring can't tell which of them holds the answer, so it can't measure ranking.

**Not in this project:** checking the candidates before reranking, sending images to the chat model, new questions, and changes to the judge scores or `evals.intent`.

## 2. Labels

`questions_v2.jsonl` holds the same 110 questions. `pages` is replaced by:

- **Facts:** what the answer needs. One for simple, memory and diagram questions, two for multi-hop. Each lists its essential evidence (grade 2), and any one piece covers the fact.
- **Supporting evidence** (grade 1): related, but not enough to answer. It may be empty.

A piece of evidence is one of:

- **Quote:** document, page and text. At most 160 characters, the chunk overlap, so a chunk border can't split it out of every text chunk.
- **Figure:** document and page, with the figure number if it has one.

No-answer questions have no evidence and get no retrieval scores.

**Labelling:** Claude drafts from the documents and looks for places the page labels missed. That added the figure on slide 9 to `07-multi-hop-2`, which now opens on slide 8 so the open page doesn't hold the answer, and glossary page 16 to `13-memory-3`. One page each of `06-multi-hop-2` and `10-multi-hop-2` turned out to be only supporting. The user spot-checks 20 questions, two per document, mostly multi-hop, diagram and scanned ones.

**Checking quotes:** a test finds each quote on its page in the files with stored text. The two scans have none, so their quotes are checked once, by hand, against the original book, whose hash is in `evals/documents/plan.py`. The book is not in the repo and has to be downloaded.

## 3. Matching

- A passage must come from the evidence's document and page.
- **Quote:** the passage holds at least 80% of the quote's words, in the same order. This copes with OCR errors and with pdfium mixing columns. The words needn't be close together, because a passage is at most 1,200 characters.
- **Figure:** the passage is that figure's own, even if its description misses the detail. A bad description then shows as evidence found, answer wrong.
- The cutoff is the same for every parser. It was set on 463 pairs of a quote and a parser, against all the chunks of the three parsers. The best passage for every quote scored at least 0.88. Passages without the quote scored at most 0.79, except one at 0.83, which stops just before the quote's last words.

**Unreadable evidence:** if no chunk in the library matches any essential evidence for a fact, the fact counts as not found and the report lists it as unreadable. The run goes on.

## 4. Scores

| Score | Per question |
| :--- | :--- |
| Hit@5 | 1 if the five passages cover every fact, otherwise 0 |
| MRR | 1 / rank of the first passage that states any fact, or 0 |
| Precision@5 | Passages matching any evidence, essential or supporting, divided by 5 |
| nDCG@5 | Each fact earns 2 and each supporting piece 1, only at the first passage that holds it, discounted by rank |

The perfect ranking for nDCG comes from the labels, one passage per fact or supporting piece, so it is the same for every parser. A passage that holds two of them earns both, and the score is capped at 1.

Questions on a document that failed to index score 0 on all four. Precision will look low, because most questions need one fact.

## 5. Running and reporting

- Every `evals.chat` run reports the four scores next to "answer correct", in the same groups as now. "Page found" goes from the report, the comparison and Langfuse.
- A retrieval-only flag stops after search: no answer and no judge. The chat model is still called, because `understand` rewrites the query. Such a run can't be resumed as a full one.
- Scores are worked out from the saved passages when the report prints, not stored as the truth. Labels can then change without a new run.
- Each saved passage records whether it is a figure's own.

**Saved runs** are rescored without model calls by `python -m evals.chat.rescore <file>`, so files made with `questions_v1.jsonl` must stay readable. Limits:

- Older files don't mark figure passages. Described figures can be recognised by "In the picture:".
- The runs from before figures were added (no `image_model` in the file) have no figure passages, so questions that need a figure can't match: the 20 diagram ones, `02-multi-hop-2` and `03-multi-hop-2`. The report leaves them out of the search scores and says so.
- Unreadable evidence is listed for a saved run only if the library still holds the same chunks.

## 6. Picking a parser

Hit@5 takes the place of "page found" in both rules of the earlier spec, and "answer correct" keeps its role. MRR, then nDCG@5, break ties before speed does. The limit for the clean questions stays at 2, because no question changed on Hit@5 between the two saved baseline runs. The rescored runs don't change the result: Docling stays the local default. The numbers are in section 6 of the earlier spec.

## 7. Order of work

1. Scoring and matching, with tests.
2. Labels in `questions_v2.jsonl` and their test. The user spot-checks 20.
3. Report, comparison, Langfuse scores and the retrieval-only flag.
4. Rescore the saved runs and check the parser decision.
5. Update `docs/architecture.md`, the README results and the earlier spec, and remove the scoring part of ADR 0005.

Ask before any paid run. None is needed for steps 1 to 4.

**Tests:** both facts needed for a hit, a repeated fact credited once, one passage holding two facts, mixed columns and OCR errors matching, the wrong page not matching, a figure's own passage against other text on its page, unreadable evidence, a failed document, the retrieval-only flag making no judge calls, and old result files still opening.
