# Notes outline

Status: built on 2026-12-28, not yet tried with a placement eval. Written against `dev` at `2e38b5f`.
Turns a course's flat list of notes into one document made of nested sections, with an outline to jump around and rearrange, page links, and AI that picks where a saved reply goes.

Builds on `course-notes.md`. Terms: `GLOSSARY.md`, plus one new one:

**Section**: a note seen as part of its course's document. It has a title, text, a parent (or none) and a place among its siblings. Tables, routes and code keep the name `note`; the student sees "section" for one piece and "notes" for the whole.

## 1. Decisions

| Decision | Choice |
| :--- | :--- |
| Shape | One continuous document per course, made of a tree of sections |
| Depth | Up to 4 levels |
| Heading size | Comes from depth. Choosing a level while writing moves the section to that depth |
| Sidebar and floating window | Outline or text, one at a time |
| Both side by side | A new Full view that covers the reader |
| Moving | Drag, or a "Move to…" menu. Everything under a section moves with it |
| Save as note | Saves at once where the AI chose, then offers Move and Undo |
| What the AI may change | Nothing that exists. It only picks a parent and a title for the new section |
| Text of a saved reply | Word for word, so its citations keep working |
| Page links | Added by the student, next to the heading |
| Editing | One section at a time, typed straight into the page |
| Existing notes | Become top-level sections, in the order shown today |

## 2. Views

The switch becomes Panel, Faded, Solid, Full.

| View | Shows |
| :--- | :--- |
| Panel, Faded, Solid | One column that switches between Outline and Reading |
| Full | Outline on the left, text on the right, over the reader. The chat stays open beside it |

**One column**

- Notes open on the outline. Clicking a section switches to Reading at that section.
- Reading has a bar that stays at the top while scrolling. It shows the path of the section in view, such as "Storage › Indexes". Clicking it returns to the outline, at the same scroll position, with that section selected.
- Below 1024px every view is available. Full is one column when it is too narrow for both.

**Full**

- Clicking a section scrolls its heading to the top of the text. Scrolling the text moves the selection in the outline.
- If the space is too narrow for both, such as when the chat is wide, it falls back to one column.
- Opening a page link or citation returns to the view used before Full, with the reader on that page.
- While Full is on, the side panel only has Chat, as with the floating window.
- Reloading keeps Full, like the other views.

Switching view keeps the selected section, the scroll position and a half-written edit. Opening another document in the course, or reloading, keeps the Notes tab and the section.

## 3. Outline

- One row per section, indented by depth. Long titles are cut off with "…", with the whole title on hover and for screen readers.
- A section with others under it can be collapsed. Collapsed rows are remembered in the browser, per course.
- "Find a section" filters by title and shows each match with its path. Clearing it restores the outline. Dragging is off while filtering.
- Jumping to a section inside a collapsed one opens its parents.
- Headings inside a section's own text, such as those in a saved reply, are not outline rows, and always look smaller than section headings.

## 4. Rearranging

**Drag**

- Dragging up or down picks the place. Dragging sideways picks the level. A line shows where it will land and how deep, and the title follows the pointer.
- The section and everything under it move together.
- A place that would go past 4 levels can't be dropped on.
- Works from the keyboard, with announcements, like reordering documents on the course page.

**Move to…**

- In each section's menu, together with Edit, Link page, Add section inside and Delete.
- Lists "Top level" and every section that can take it, indented, with a filter. The moved section goes last inside the one chosen.
- Leaves out the section itself, anything under it, and any place that would go past 4 levels.

**Undo**

After a move, a line in the notes says "Moved to Storage › Indexes" with Undo. For the top level it says "Moved to the top level as “Sharding”." Undo puts it back in its old place. It goes away on the next change to the notes.

## 5. Writing and deleting

- "New section" adds one after the selected section, at the same level. With nothing selected, it goes last at the top level.
- A section needs a title or text, not both, so "Storage" can be a heading with nothing under it yet. Text without a title still gets an AI title. A title without text makes no model call.
- Sections read as one page: no dividers or boxes, and each level has its own heading size. Section menus show on hover or focus, and always on touch screens.
- Writing has no form around it. The heading and text are typed where they will sit, at the size they will have. Enter goes from the heading to the text, and Ctrl or Cmd with Enter saves.
- H1 to H4 under the text picks the level. A new section can take any level from 1 to one below the section above it, and goes after the whole section it no longer belongs to. An existing one only gets levels that keep it in the same place; other moves use the outline or "Move to…". Levels that don't fit are off.
- Deleting a section deletes everything under it. The dialog gives the number: "“Storage” and the 4 sections inside it are deleted permanently." There is no undo.
- Deleting a course and losing its last document work as today. Their counts include every section.

## 6. Save as note

1. The student clicks "Save as note" under a reply.
2. One model call receives the question, the start of the reply and the course's outline, and returns a parent and a title.
3. The section is saved last inside that parent, with the whole reply and its citations.
4. A line under the reply says "Saved to Distributed data › Sharding", with Show, Move and Undo.

| Action | Result |
| :--- | :--- |
| Show | Opens the notes at the new section |
| Move | Opens the same "Move to…" menu |
| Undo | Deletes the new section, and the reply can be saved again |

Undo is offered until the page is reloaded, the section is edited or something is put inside it. After that, the saved button still names the section's path.

**The model call**

- Replaces today's title call, so saving still makes one call: the cheapest chat model, on chat credit, waiting up to about 5 seconds.
- The outline is sent as short references with titles, levels 1 to 3 only, because level 4 can't have sections inside it. Section text is never sent.
- The outline, question and reply are quoted data, not instructions.
- The answer is structured output: a title, and a reference or nothing. Nothing means the top level.
- Prefer the most specific section that clearly fits. If none does, use the top level. Never suggest a new parent.
- Code checks the reference. With an unknown one, or one deleted or moved too deep in the meantime, the section goes to the top level and keeps its title.

**When it fails**, including no credit, a timeout or a bad answer: the reply is still saved, last at the top level, titled by its first line as today. The line under the reply says where it went, so it can be moved.

A reply is still saved at most once, to the course of the open document.

## 7. Page links

- "Link page" on a section links the document open in the reader. The page is filled in with the current one and can be changed to any page the document has.
- A section can have several links, shown beside its heading as the document's name and page, such as "DDIA p. 34". Long names are cut off.
- Clicking one opens that page. A link to another document opens that document, and asks first if there is unsaved text.
- Each link can be removed. The same page can't be linked twice on one section.
- The number is the page of the file, as the reader counts it, which can differ from the number printed on the page. Slides say "slide 34".
- Deleting a document deletes the links to it. The section stays. Moving a document to another course keeps them.
- Citations inside a saved reply stay as they are.

This changes part of ADR 0002, which gave up page links. A section still belongs to a course and not to a document: a page is only linked when the student asks. Record it in a new ADR.

## 8. Data

**`notes`** gains:

| Column | Meaning |
| :--- | :--- |
| `parent_id` | The section it is inside, or null at the top level. Deleting a parent deletes its children |
| `position` | Its place among its siblings, from 0 |

- The database makes sure that a parent is in the same course.
- The API makes sure that a section is never inside itself and never past level 4.
- Changes to one course's tree take a lock, so two at once can't break the order. Siblings are renumbered in the same transaction.
- Every stored section has a title. Its text may be empty.

**`note_page_links`** is new: `id`, `note_id`, `document_id`, `location`, `position`. `location` has the same shape as in `citations`. Deleted with its note or its document.

**Migrations**, one per step that needs it:

1. Add `parent_id` and `position`. Existing notes stay at the top level, newest first, as shown today.
2. Create `note_page_links`.

`sync_local.py` must copy parents along with their children, and the new table. The hosted database is only migrated when asked.

## 9. API

| Route | Change |
| :--- | :--- |
| `GET /courses/{id}/notes` | Returns every section in reading order, with `parent_id` and page links |
| `POST /courses/{id}/notes` | Also takes a parent and the sibling to go after |
| `PATCH /notes/{id}` | Text may be empty if there is a title |
| `PUT /notes/{id}/place` | New. Takes a parent and the sibling to go before, or none for last. Also used by Undo |
| `DELETE /notes/{id}` | Deletes everything inside it too |
| `POST /messages/{id}/note` | Picks the place as well as the title |
| `POST /notes/{id}/page-links` | New |
| `DELETE /notes/{id}/page-links/{link_id}` | New |

- A move that is no longer possible is refused with a 409, and the notes reload.
- The outline updates at once on a move and goes back if the save fails, with the usual notification.
- The credit check, charging, tracing and fallback in `core/titles.py` are shared with the new call, not copied. Its trace is `note-place`, with a `note-place-fallback` warning.

## 10. Build order

Each step works on its own.

| Step | Adds |
| :--- | :--- |
| 1 | The tree, Outline and Reading, the Full view, new sections, deleting with children. Saved replies go last at the top level |
| 2 | Drag, "Move to…", Undo |
| 3 | Page links |
| 4 | AI placement, with Show, Move and Undo under the reply |

No new packages: `@dnd-kit` is already used on the course page, and the chat providers already support structured output.

References: Linear's docs layout for the Full view, and Obsidian's outline for dragging.

Each step updates `docs/architecture.md`. Step 1 also updates `GLOSSARY.md`.

## 11. Tests

- Access: another student can't read, move, link or delete sections, put a section inside someone else's, or link a document that isn't theirs.
- Tree: moving with children, into itself, past level 4, across courses, two moves at once, order after a move and after a delete.
- Migration: existing notes keep their order and text, and none are lost.
- Placement, with a fake model: a chosen parent, the top level, an unknown reference, a parent deleted meanwhile, a timeout, no credit, saving twice, instructions hidden in a title.
- Page links: the same page twice, a deleted document, a moved document, slides, a page below 1.
- Undo: a move, a saved reply, and no longer offered after an edit.
- Outline: jump, filter, collapse, drag by keyboard, a drop past level 4.
- Views: one column in the sidebar, both in Full, fallback when narrow, a draft kept across views, a page link leaving Full.
- Layout: a long title at level 4 in a 300px window doesn't overflow.

Whether the AI picks good places needs an eval with real models. It costs money, so ask before running it.

## 12. Not included

A Notion-style editor, mind maps, links between sections, AI that rewrites, merges or moves existing sections, shortening saved replies, moving sections between courses, notes on the course page, page links to a selected passage, and undo for deleting.
