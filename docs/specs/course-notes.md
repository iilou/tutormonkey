# Course notes

Status: built on 2026-12-27. Written against `dev` at `0652c34`.
Renames annotations to notes, ties them to courses, and makes every document belong to exactly one course. Structure only: notes get a visual revamp later.

Terms: `GLOSSARY.md` (Course, Unsorted, Note, Speaker notes).

## 1. Decisions

| Decision | Choice |
| :--- | :--- |
| Word | "Note" everywhere: UI, code, routes, tables, traces, docs. The slide reader's "Notes" button becomes "Speaker notes" |
| Document and course | Exactly one course per document, required by the database |
| Empty course | Not allowed, except Unsorted |
| Unsorted | One per student. Can't be renamed, described or deleted |
| Delete a course | Two choices: the course only, or the course with its documents. Its notes are deleted either way |
| Last document leaves | Warn, then delete the course and its notes. Unsorted stays, but its notes go |
| What a note has | Course, title, text, citations. No document or page. Newest first |
| Saving a reply | Goes to the course of the open document. Once per reply |
| Library upload | Always makes one new course for the batch, titled by AI from the file names |
| Course page upload | Adds to that course |
| New course button | Needs at least one existing document |
| Failed file check | The document is removed and the error names it |
| Chat scope | Course, Global, Self, None. Default Course, or Self in Unsorted |
| Notes view | Panel, Faded or Solid. The last two are one window over the reader |
| Course page | No notes there yet |

## 2. Courses

**Unsorted** is a row in `courses` marked as built in, created the first time it is needed. It is listed last, and hidden while it has no documents. The API refuses to rename, describe or delete it, or to upload or add documents to it: documents only arrive by losing their course. They leave by being picked into another course. A student may still name their own course "Unsorted".

**Documents move** in these ways:

| Action | Result |
| :--- | :--- |
| Remove from a course | Goes to Unsorted. Undo works as today |
| Pick into a course, or into a new one | Leaves its current course |
| Delete the course only | All its documents go to Unsorted |

**Losing the last document**, by any of these or by deleting the document, deletes the course and its notes. The dialog says so first, with the number of notes. Picking documents into another course can empty several courses at once, so that dialog names each one. The picker can't be saved with nothing selected. There is no undo for a removal that deleted a course.

The API checks this itself: a request that would delete a course is refused with a 409 unless it says the student confirmed it. A document still uploading counts as a document.

**Deleting with documents** also deletes their files and covers from storage. The dialog gives the number of documents and notes.

## 3. Upload

1. The first upload of a Library batch carries every file name in the batch. The API writes the title, then creates the course and the document in one transaction, so a course never exists without a document.
2. The rest of the batch uses the returned course ID.
3. A file that fails its check is deleted with its stored file. If that empties the course, the course goes too, and the next file in the batch starts a new one.
4. An interrupted upload stays, with "Check upload", as today.

The title uses the cheapest chat model on chat credit, waits up to about 5 seconds, and falls back to the first file's name without its extension. If the student already has a course with that name, a number is added. The title code that notes use moves to `core`, because `documents` can't import another feature.

## 4. Notes

- Routes: `GET` and `POST /courses/{id}/notes`, `POST /messages/{id}/note`, `PATCH` and `DELETE /notes/{id}`.
- Every document in a course shows the same list.
- Moving a document leaves its old course's notes where they are.
- The page badge, "Go to page" and sorting by page are gone. Citations on a saved reply still open the cited page.
- A saved reply's button says which course it was saved to.

## 5. Notes view

Header: a sliding Panel, Faded, Solid switch on the left, the same `Tabs` as the Library's, and a "New note" button on the right, the same as "New chat".

| View | Behaviour |
| :--- | :--- |
| Panel | The Notes tab in the side panel, as today |
| Faded | A see-through window over the reader. Solid while the pointer is over it or focus is inside it |
| Solid | The same window, always opaque |

- The window can be dragged and resized, and never leaves the reader. Shrinking it doesn't shrink the text.
- If the reader gets smaller, the window moves and shrinks to fit.
- It works from the keyboard too: arrow keys move and resize it.
- While it floats, the side panel only has Chat. Closing the side panel leaves the window open.
- View, position and size are remembered in the browser.
- Switching view keeps a half-written note.
- Below 1024px the side panel covers the reader, so choosing a view over the reader closes it, and Panel opens it again.
- On touch screens, tapping the faded window makes it solid until something outside it is tapped.

## 6. Chat scope

The menu lists Course ("This course"), Global, Self, None. The course is always the open document's, so the API works it out and `course_id` leaves the request. "Ask about this course" on the course page no longer needs the `chatCourse` link, only a way to open the chat.

## 7. Migration

Three new migrations, one per step that ships on its own. Old migration files stay as they are.

1. Rename `annotations` to `notes` and `citations.annotation_id` to `note_id`, with their indexes and constraints.
2. Create Unsorted for each student with documents that have no course, and move those documents in.
3. Give each note its document's course, then drop `document_id` and `page`.
4. Delete courses without documents.
5. Make `documents.course_id` required.

`sync_local.py` copies notes by course instead of by document. The hosted database is only migrated when asked.

## 8. Tests

- Access: another student can't read, write or delete notes, or move documents into a course that isn't theirs.
- Courses: both ways to delete, every way to lose the last document, the 409 without confirmation, Unsorted refusing changes, two removals at once.
- Upload: one course per batch, first file failing, all files failing, title fallback, duplicate titles.
- Migration: documents without a course, notes, empty courses.
- Scope: order, default, default in Unsorted.
- Window: stays inside the reader, remembers its place, keeps a draft across views, replaces the side panel on small screens.

## 9. Not included

Notes on the course page, a "Move to course" action on a document, several note windows, titles from file contents, and any restyling of notes.
