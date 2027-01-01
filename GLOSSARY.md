# TutorMonkey

A private document reader where students read their own files, chat with an AI about them and take quizzes on them.

## Language

**Course**:
A named group of one or more documents, with its own **Notes**. Every document is in exactly one course, and a course that loses its last document stops existing.
_Avoid_: Folder, collection, stack

**Reading order**:
The order a student gives the documents of a **Course**. Documents they haven't placed come last, oldest first.
_Avoid_: Sort order, position, sequence

**Unsorted**:
The one built-in **Course** per student, holding documents whose course was deleted or that were taken out of one. Unlike other courses it can be empty, and it can't be renamed, described or deleted.
_Avoid_: Orphanage, not in a course, loose documents

**Note**:
A titled piece of the student's own editable text that belongs to one **Course**, not to any document in it. It may start as a saved chat reply or be written from scratch.
_Avoid_: Annotation, saved response, comment

**Section**:
A **Note** seen as part of its course's notes: a heading with its text, possibly inside another section and with others inside it. The student sees "section" for one piece and "notes" for the whole.
_Avoid_: Heading, block, subnote

**Chat**:
One titled thread of questions and AI replies. It belongs to the student, not to a document, so it outlives the documents it talks about.
_Avoid_: Conversation, thread, session

**Turn**:
One question in a **Chat** together with the reply it got, or the failure if it got none.
_Avoid_: Exchange, message pair

**Page**:
One numbered unit of a document: a page of a PDF or a slide of a deck.
_Avoid_: Location, position

**Scanned page**:
A **Page** whose content is one picture, so its words can't be selected. A stamp that a scanning app adds as text doesn't change that, but a scan with its full text stored in the file is not a scanned page.
_Avoid_: Image-only page, OCR page

**Figure**:
A picture, diagram or chart on a **Page**, often with a number and caption, such as "Figure 5.2", that a student can ask about by name. A table is not a figure.
_Avoid_: Image, illustration, diagram

**Bookmark**:
The one spot in a document that a student chose to return to. A document has at most one, and opens there unless a link names a **Page**. It only changes when the student moves or removes it, never by reading on.
_Avoid_: Reading position, last read, progress

**Speaker notes**:
The presenter's text stored inside a slide deck file. Unrelated to a **Note**, and always called by the full name.
_Avoid_: Notes

**Quiz**:
An open-ended run of questions on one document, attached for good to the chat reply that offered it. It has no finish: it can be continued at any time until its **Quiz scope** has nothing left to ask about.
_Avoid_: Quiz session, active quiz, test

**Quiz scope**:
The part of the document a **Quiz** may ask about: all of it, a range of **Pages**, a topic, or a topic within a range. Fixed when the quiz is created, and unrelated to the scope that chat searches.
_Avoid_: Quiz source, coverage

**Quiz request**:
A reader's chat message asking to be quizzed, in any wording. It is the only way a **Quiz** begins.
_Avoid_: Quiz command, start quiz

**Open question**:
The one question in a **Quiz** that the reader has not yet answered, skipped or given up on.
_Avoid_: Active question, current question

**Fact**:
One thing an answer needs in order to be complete. A question that joins two parts of a course needs two.
_Avoid_: Hop, requirement

**Evidence**:
A quote or **Figure** on a **Page** that helps answer a question. It is essential if it states a **Fact** on its own, and supporting if it is only related.
_Avoid_: Label, span, source

**Gap**:
A **Fact** that a question needs and that the passages given to the AI do not state. A reply may fill it from general knowledge, as long as it says so.
_Avoid_: Refusal, missing context, no-answer
