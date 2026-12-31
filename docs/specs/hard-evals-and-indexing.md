# Hard evals and swappable parsers

Status: approved on 2026-12-30. Written against `dev` at `55480cd`.
Replaces the retrieval and generation evals with one harder eval, then makes the file parser swappable so indexing can be improved and measured.
Changed on 2026-12-31: search is scored on evidence instead of pages. See [Evidence scoring for retrieval](evidence-scoring.md).

Terms: `GLOSSARY.md` (Course, Chat, Turn, Page, Scanned page, Figure).

## 1. Goal

Chat fails today on four kinds of question:

| Problem | Example | Why it fails today |
| :--- | :--- | :--- |
| A named figure | "What does fig. 9.13 show?" | Nothing links a figure number to its page, and search isn't told which document is open |
| Something only drawn in a figure | "Which stage comes after the lysosome in the phagocytosis diagram?" | Pictures are never read |
| Scanned pages | Any question about a scanned lecture | The document is rejected: "Scanned PDFs are not supported yet" |
| Bad layout | Any question about a three-column page | Text is read in the order the file stores it, so sentences from different columns get mixed |

The work is done when an eval measures all four, and the parser that wins under the rule in section 6 handles them better than today's.

**Not in this project:** longer chat memory (measured only), re-indexing documents users already uploaded, selecting text on scanned pages, and putting the winner live, which is part of [Hosting on Google Cloud](google-cloud-hosting.md).

## 2. Test documents

Ten documents from one course, in one library. Each chapter appears once, so search can't find a clean twin of a scanned one.

**Source:** *Concepts of Biology*, 1st Canadian Edition, with the slide decks made by its own authors. CC BY 4.0. [Book](https://opentextbc.ca/biology/), [PDF](https://openlibrary-repo.ecampusontario.ca/jspui/handle/123456789/345), [decks](https://opentextbc.ca/biology/back-matter/powerpoints/).

| Kind | Documents |
| :--- | :--- |
| Clean PDF (4) | 4 How Cells Obtain Energy, 6 Reproduction at the Cellular Level, 8 Patterns of Inheritance, 13 Animal Reproduction |
| Slides, PPTX (3) | 2 Chemistry of Life, 3 Cell Structure, 7 Cellular Basis of Inheritance |
| Scanned (1) | 9 Molecular Biology |
| Scanned and distorted (1) | 5 Photosynthesis |
| Three columns (1) | 10 Biotechnology |

"Messy" below means the last three. "Clean" means the other seven.

**How the messy ones are made**, by a script that gives the same files every time:

- **Scanned:** each page becomes one picture at 150 dpi. No text is left in the file.
- **Scanned and distorted:** the same, plus a different small distortion on each page: rotation up to 2°, skew up to 1°, slight blur, and scale between 92% and 108%. A person must still be able to read every page easily.
- **Three columns:** the chapter is laid out again in three columns, with its figures and captions. The text is written to the file one line at a time across all three columns, so it looks right but reads in the wrong order.

**Before publishing:** the repo is public. Every figure credit in the ten documents is checked, and any figure we may not republish is blanked out. The folder gets an attribution file naming the book, its authors, the licence and what we changed.

## 3. Questions

100 questions, plus 10 that the documents can't answer. AI writes them from the page images. You review them yourself, and no review tool is built.

| Category | Count | Per document | Recipe |
| :--- | :--- | :--- | :--- |
| Simple | 30 | 3 | One fact from one page. Answer in one or two sentences |
| Memory | 30 | 3 | A follow-up that only makes sense with an earlier turn |
| Diagram | 20 | 2 | The answer is in the picture, and not in its caption or the text |
| Multi-hop | 20 | 2 | Needs exactly two pages |
| No answer | 10 extra | 1 | Sounds like the course, but no document answers it |

Every question in a category follows the same recipe, so difficulty stays even within it.

**All questions**

- They sound like a student: "what happens to pyruvate if there's no oxygen", not "According to section 4.4…".
- They never copy five or more words in a row from the page, except for terms.
- Each has one main document, which is the one open in the reader, along with the page the student is on. That page is not the one holding the answer, except in memory questions, where it can be.
- Search covers the whole course, as in the app.

**Memory**

- Distance is counted in turns. 1 turn ago means the turn just before the question.
- 10 questions refer to 1 turn ago, 10 to 3, 5 to 5 and 5 to 10. Each document gets one at 1 turn, one at 3, and one at either 5 or 10.
- Earlier turns are written into the question file, never generated, so each run sees the same chat.
- The turns in between are about other topics.
- A person reading the whole chat can tell which turn is meant. The question alone isn't enough to search with.

**Diagram**

- 10 name a figure ("what does fig 9.13 show for thymine dimers"). These come from the PDFs, because the slides don't number their figures.
- 10 describe it ("in the picture of the cell membrane, what sticks out of the top"). Six of these are about slides.

**Multi-hop**

- 10 need two pages of one document, at least three pages apart. 10 need two documents. Each document is the second one exactly once.
- Reading only one of the pages gives a wrong or incomplete answer.

**What each question stores:** id, category, open document and page, question, earlier turns, how many turns back, the facts needed, and a reference answer. Each fact lists the quotes and figures that state it. If several give the same fact, all of them are listed as acceptable.

## 4. The eval

One command replaces `evals.retrieval` and `evals.generation`, which duplicate much of their code. The quiz-request eval (`evals.intent`) stays as it is.

**A run, for one parser:**

1. Index the ten documents under an eval user in the local database. There is one user per parser, and documents that haven't changed are skipped. A document that fails to index stays failed, and its questions count as wrong. The run doesn't stop.
2. For each question, call the same functions as the app: understand the message, search, build the prompt, answer.
3. Score it.

**Scores per question:**

| Score | Meaning |
| :--- | :--- |
| Hit@5 | The five passages cover every fact the question needs. No model involved |
| MRR, precision@5, nDCG@5 | How well search ranked them. No model involved |
| Answer correct | The judge model compares the answer with the reference answer |

For no-answer questions there is one score: whether the AI said it couldn't find it. The existing faithfulness and citation checks are kept and shown below the main table.

Quotes and figures are used instead of chunks because each parser cuts text differently, so chunk labels would break with every new parser. A figure counts as found even if its description is wrong, so for diagram questions "answer correct" is the score that shows real progress.

**The report shows:**

- The scores by kind of document and by category, with memory split by distance.
- A comparison with an earlier run, listing each question that went from right to wrong or back.
- Per parser: seconds per page, peak memory, and cost.

**Limits**

- It refuses to run against anything but the local database.
- A run stops at $2.00. I expect well under that, and the real cost gets recorded after the first run.
- Each messy kind has only 10 questions, so one question moves its score by 10 points. This shows big wins, not small ones.
- The same 100 questions are used to improve the app and to score it. Later batches, written from real student questions, should be kept aside as a fair test.

**Removed:** the 8 old PDFs, the 193 old questions, their baseline, and `.github/workflows/retrieval-eval.yml`, which can't run without them. The README results are replaced with the new ones.

## 5. Indexing

### The parser

A parser takes a file and returns its pages. Each page is a list of blocks in reading order:

| Block | Holds |
| :--- | :--- |
| Text | The text |
| Table | The table as text, one line per row, with its header |
| Figure | Its number if it has one, its caption, and the cropped picture |

Everything after that is shared by all parsers: chunking, figure descriptions, embedding and saving. No library's own types leave its parser file, so adding a library means adding one file and one line in the list of parsers. Settings choose the parser for PDFs and for slides separately.

**First round:**

| Parser | PDF | Slides |
| :--- | :--- | :--- |
| Today's | pdfium | python-pptx |
| Light OCR | pdfium, plus RapidOCR on scanned pages | python-pptx, plus the pictures on each slide |
| Docling | Docling | Docling, plus RapidOCR on the pictures on each slide |

- Everything runs on our own machine. No file goes to an outside OCR service.
- Moving today's parser behind the new interface must not change its chunks. A test checks this.
- Docling and RapidOCR go in a separate dependency group, so the API and Lambda images don't grow.
- The model files each library downloads are pinned to a version.

### Chunking

- Text is cut as today: 1,200 characters with 160 overlap, never across pages.
- A table stays in one chunk if it fits. If not, it is split between rows and the header is repeated.
- A figure is always its own chunk: number, caption, then description.

### Figure descriptions

- While indexing, the cheapest chat model that can read images describes each figure once: what it shows, every label, and the order of any steps. The limit is 800 characters.
- Only the cropped picture and its caption are sent, to a provider chat already uses.
- Pictures covering less than 3% of the page, such as logos, are skipped. At most 300 figures are described per document, in page order.
- The cost is charged to indexing credit. It is about $0.00014 per figure, so about $0.04 at the limit.
- If a description fails, or credit runs out partway, the figure keeps its number and caption, and the document still becomes ready.
- With no image model available, as with local Ollama, only captions are used.

### Figure lookup

- When a question names a figure ("fig 9.13", "Figure 9-13", "fig. 9.13b"), code finds the number without a model call. It looks in both the message and the rewritten search query, so "explain that figure again" works too.
- The figure's chunk goes first among the five passages, and normal search fills the rest.
- The open document is checked first, then the other documents in the chat's scope.
- If no figure has that number, search runs as usual.
- This needs one new nullable column on `chunks` for the figure number.

### What readers notice

- Scanned PDFs can be uploaded, searched and quizzed on. If OCR finds nothing, the message is "No readable text could be found in this file."
- Citations still open the right page.
- Text on scanned pages still can't be selected.
- Existing documents stay as they are until indexing is retried on them.

## 6. Picking the winner

A new parser replaces today's if both are true:

1. Its Hit@5 is higher on the 30 messy questions.
2. Its Hit@5 is at most 2 questions lower on the 70 clean ones.

If both new parsers pass, the one with more correct answers on the messy questions wins. If they tie, MRR decides, then nDCG@5, then speed.

The first baseline is run twice, to see how many questions change by chance. If more than 2 of the 70 clean ones do, the limit in rule 2 is raised to that number before any new parser is scored.

The first four results below were scored on pages, before evidence scoring replaced it. The decision holds under both.

**Baseline, 2026-12-30, GPT-6 Luna:** no question changed on page found between the two runs, so the limit stays at 2. To win, a parser must find the right page for more than 8 of the 30 messy questions and at least 62 of the 70 clean ones. A run cost $0.06. Scores are in the README.

**Light OCR, 2026-12-30:** it passes both rules, with the right page for 27 of the 30 messy questions and 66 of the 70 clean ones. It answered 27 of the messy ones correctly, which is the number Docling has to beat. A scanned page took 4 to 7 seconds on a laptop, so a scan of about 45 to 75 pages passes the 5 minutes after which a document counts as stuck. That limit has to grow before OCR goes live.

**Docling, 2026-12-30:** it passes both rules, with the right page for 27 of the 30 messy questions and 67 of the 70 clean ones. It answered 28 of the messy ones correctly, one more than light OCR, so it is ahead by the rule above. One answer is within chance: 8 of 110 changed between the two baseline runs. It takes about twice as long as light OCR on a scanned page, 2.3 seconds instead of almost none on a page with stored text, and 2.8 GB of memory instead of 0.8 GB. In the eval run its 44-page scan took 5.6 minutes, so the 5-minute limit has to grow for Docling too, also for text PDFs above about 130 pages. Slides use Docling for the text and RapidOCR for the pictures, because Docling doesn't read those.

**Figures, 2026-12-31:** all three parsers were scored again with descriptions and number lookup. Correct answers on all 100 questions went from 64 to 74 with today's parser, from 90 to 91 with light OCR and from 93 to 94 with Docling. On the 20 diagram questions they went from 5 to 14, from 13 to 17 and from 17 to 18. Both new parsers still pass both rules:

| With figures | Right page, messy (30) | Right page, clean (70) | Correct, messy (30) |
| :--- | :--- | :--- | :--- |
| Today's | 8 | 63 | 9 |
| Light OCR | 27 | 65 | 27 |
| Docling | 26 | 67 | 29 |

The two extra correct answers of Docling are still within chance. A description that is wrong gives a wrong answer with a citation, where the AI used to say it couldn't see the picture.

**Rescored on evidence, 2026-12-31:** the same saved runs, scored again without calling a model. No question changed on Hit@5 between the two baseline runs, so the limit stays at 2.

| With figures | Hit@5, messy (30) | Hit@5, clean (70) | Correct, messy (30) |
| :--- | :--- | :--- | :--- |
| Today's | 8 | 64 | 9 |
| Light OCR | 27 | 66 | 27 |
| Docling | 26 | 67 | 29 |

**Decision, 2026-12-31: Docling.** It and light OCR both pass both rules, and Docling answered more of the messy questions correctly, 29 against 27 (28 against 27 before figures). The margin is within chance. The local default is set in `infra/local/start.mjs`, not in the settings' defaults, which production uses.

The winner becomes the local default. It goes live with the move to [Google Cloud](google-cloud-hosting.md), which comes next and is sized from the speed and memory measured here. Until then, production keeps today's parser.

## 7. Order of work

Each step ends with something that works.

| Step | Result |
| :--- | :--- |
| 1. Documents | The ten files, the script that makes them, credits checked, attribution written |
| 2. Questions | 110 questions, ready for you to review |
| 3. Eval | The new command works end to end on free local models. Old evals and test set removed |
| 4. Baseline | Today's parser scored twice. The README shows the results |
| 5. Parser interface | Today's parser moved behind it, with identical chunks |
| 6. Light OCR | Scored against the baseline |
| 7. Docling | Scored against the baseline |
| 8. Figures | Descriptions and number lookup, scored on all three parsers |
| 9. Decision | The winner set as default, docs updated |

Parsers are scored before figures are added, so the report shows what each change was worth.

**I ask you first before:** every paid eval run, and applying the migration to the hosted database.

## 8. Tests

No test calls a model or the network, or downloads model files.

| Area | What is tested |
| :--- | :--- |
| Parser interface | Today's chunks are unchanged. Pages keep their numbers, including empty and damaged ones |
| Light OCR | OCR runs only on scanned pages, using a fake OCR engine |
| Docling | A saved Docling result is turned into the right pages and blocks |
| Chunking | Tables split between rows with their header. Figures are never merged with text |
| Descriptions | Failure, no credit, no image model and the 300 limit all still leave the document ready. Usage is charged to indexing credit |
| Lookup | Number formats, open document first, scope respected, and another user's figure never found |
| Eval | Page scoring for one and two pages, failed documents counted as wrong, memory distances right, refusal to run on a hosted database |
| Question file | The counts in section 3 hold, and every page named exists |
| Documents | The scanned files contain no text. The three-column file reads in the wrong order. Building twice gives the same files |

In the browser: upload a scanned PDF, ask about it, open its citation, and ask about a figure by number. The failure path is a scan with no readable text.

## 9. Settled along the way

- **Why biology:** it is widely studied (287,232 AP exams in 2025), its figures are numbered like "Figure 9.13", and its own authors made the decks. *Anatomy & Physiology* (Douglas College) has more text and tables, but its decks are non-commercial, its figure numbers restart in every unit, and at least 10 figures would need blanking out.
- **A licence note:** the book is based on an OpenStax title. OpenStax's current pages forbid use with AI without permission. This edition carries no such notice, and it was published under CC BY, which can't be withdrawn.
- **Weak spot:** the book has few tables, so table handling is barely measured. Unit tests cover it instead.
- **New dependencies, approved:** Docling and RapidOCR for parsing, and `reportlab` in development only, to write the three-column PDF.

Decisions: [ADR 0005](../adr/0005-parsers-return-pages-of-blocks.md) and [ADR 0006](../adr/0006-ocr-local-figure-crops-to-chat-provider.md). `docs/architecture.md` is updated as each step lands.
