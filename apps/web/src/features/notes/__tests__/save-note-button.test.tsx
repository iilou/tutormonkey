import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeNote } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { SavedNote } from "@/types/api";

import { SaveNoteButton } from "../components/save-note-button";

const saved: SavedNote = { id: "note-1", course_id: "course-1", course_name: "Biology" };

function button(savedNote: SavedNote | null, onSaved = vi.fn()) {
  return (
    <SaveNoteButton
      messageId="message-1"
      savedNote={savedNote}
      openDocumentId="doc-1"
      onSaved={onSaved}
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
