import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeNote } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { SavedNote } from "@/types/api";

import { SaveNoteButton } from "../components/save-note-button";

const saved: SavedNote = {
  id: "note-1",
  document_id: "doc-1",
  display_name: "Biology.pdf",
  file_type: "pdf",
  page: 12,
};

function button(savedNote: SavedNote | null, onSaved = vi.fn()) {
  return (
    <SaveNoteButton
      messageId="message-1"
      savedNote={savedNote}
      openDocumentId="doc-1"
      openPage={3}
      onSaved={onSaved}
    />
  );
}

test("saves the reply in one click with the open page as a fallback", async () => {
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
  expect(body).toEqual({ open_document_id: "doc-1", open_page: 3 });
});

test.each([
  [saved, "Saved on page 12"],
  [{ ...saved, document_id: "doc-2" }, "Saved on page 12 of Biology.pdf"],
  [{ ...saved, file_type: "slides" as const }, "Saved on slide 12"],
])("says where the reply was saved", (note, label) => {
  renderWithQueryClient(button(note));

  expect(screen.getByRole("button", { name: label })).toBeDisabled();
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
