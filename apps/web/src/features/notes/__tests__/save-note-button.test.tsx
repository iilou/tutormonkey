import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useState } from "react";

import { API_URL, makeNote } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { SavedNote } from "@/types/api";

import { SaveNoteButton } from "../components/save-note-button";

const saved: SavedNote = { id: "note-1", course_id: "course-1", course_name: "Biology" };

function button(savedNote: SavedNote | null, onChanged = vi.fn(), onShow = vi.fn()) {
  return (
    <SaveNoteButton
      messageId="message-1"
      savedNote={savedNote}
      openDocumentId="doc-1"
      courseId="course-1"
      onChanged={onChanged}
      onShow={onShow}
    />
  );
}

test("saves the reply in one click", async () => {
  let body: unknown;
  let finish = () => {};
  const held = new Promise<void>((resolve) => (finish = resolve));
  server.use(
    http.post(`${API_URL}/messages/message-1/note`, async ({ request }) => {
      body = await request.json();
      await held;
      return HttpResponse.json(makeNote(), { status: 201 });
    }),
  );
  const onSaved = vi.fn();
  renderWithQueryClient(button(null, onSaved));

  await userEvent.click(screen.getByRole("button", { name: "Save as note" }));
  expect(await screen.findByRole("button", { name: "Saving note…" })).toBeDisabled();
  finish();

  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(body).toEqual({ open_document_id: "doc-1" });
});

test("says which course the reply was saved to", () => {
  server.use(http.get(`${API_URL}/courses/course-1/notes`, () => HttpResponse.json([])));
  renderWithQueryClient(button(saved));

  expect(screen.getByRole("button", { name: "Saved to Biology" })).toBeDisabled();
});

test("shows why a reply can't be saved", async () => {
  server.use(
    http.post(`${API_URL}/messages/message-1/note`, () =>
      HttpResponse.json({ detail: "The document was deleted." }, { status: 409 }),
    ),
  );
  renderWithQueryClient(button(null));

  await userEvent.click(screen.getByRole("button", { name: "Save as note" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("The document was deleted.");
  expect(screen.getByRole("button", { name: "Save as note" })).toBeEnabled();
});

function serveSavedReply() {
  const parent = makeNote({ id: "storage", title: "Storage", message_id: null });
  const reply = makeNote({ id: "note-1", title: "Sharding", parent_id: "storage" });
  let notes = [parent];
  server.use(
    http.get(`${API_URL}/courses/course-1/notes`, () => HttpResponse.json(notes)),
    http.post(`${API_URL}/messages/message-1/note`, () => {
      notes = [parent, reply];
      return HttpResponse.json(reply, { status: 201 });
    }),
    http.put(`${API_URL}/notes/note-1/place`, () => {
      notes = [parent, { ...reply, parent_id: null }];
      return HttpResponse.json(notes[1]);
    }),
    http.patch(`${API_URL}/notes/note-1`, () => HttpResponse.json(reply)),
    http.delete(`${API_URL}/notes/note-1`, () => {
      notes = [parent];
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { edit: () => (notes = [parent, { ...reply, content: "Mine now" }]) };
}

function Reply({ onShow = vi.fn() }: { onShow?: (noteId: string) => void }) {
  const [isSaved, setIsSaved] = useState(false);
  return button(isSaved ? saved : null, vi.fn(async () => setIsSaved(!isSaved)), vi.fn(onShow));
}

test("says where the reply went, and shows, moves or undoes it", async () => {
  serveSavedReply();
  const onShow = vi.fn();
  renderWithQueryClient(<Reply onShow={onShow} />);
  await userEvent.click(screen.getByRole("button", { name: "Save as note" }));

  expect(await screen.findByText("Saved to Storage › Sharding.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Saved to Storage › Sharding" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Show" }));
  expect(onShow).toHaveBeenCalledWith("note-1");

  await userEvent.click(screen.getByRole("button", { name: "Move" }));
  await userEvent.click(screen.getByRole("button", { name: "Top level" }));
  expect(await screen.findByText("Saved to the top level as “Sharding”.")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(await screen.findByRole("button", { name: "Save as note" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Show" })).not.toBeInTheDocument();
});

test("no longer offers Undo once the section was edited", async () => {
  const notes = serveSavedReply();
  renderWithQueryClient(<Reply />);
  await userEvent.click(screen.getByRole("button", { name: "Save as note" }));
  await screen.findByRole("button", { name: "Undo" });

  notes.edit();
  await userEvent.click(screen.getByRole("button", { name: "Move" }));
  server.use(http.put(`${API_URL}/notes/note-1/place`, () => HttpResponse.json(makeNote())));
  await userEvent.click(screen.getByRole("button", { name: "Top level" }));

  await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: "Show" })).toBeInTheDocument();
});
