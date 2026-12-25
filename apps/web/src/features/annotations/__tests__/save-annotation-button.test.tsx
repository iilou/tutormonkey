import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeAnnotation } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { SavedAnnotation } from "@/types/api";

import { SaveAnnotationButton } from "../components/save-annotation-button";

const saved: SavedAnnotation = {
  id: "annotation-1",
  document_id: "doc-1",
  display_name: "Biology.pdf",
  file_type: "pdf",
  page: 12,
};

function button(savedAnnotation: SavedAnnotation | null, onSaved = vi.fn()) {
  return (
    <SaveAnnotationButton
      messageId="message-1"
      savedAnnotation={savedAnnotation}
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
    http.post(`${API_URL}/messages/message-1/annotation`, async ({ request }) => {
      body = await request.json();
      await held;
      return HttpResponse.json(makeAnnotation(), { status: 201 });
    }),
  );
  const onSaved = vi.fn();
  renderWithQueryClient(button(null, onSaved));

  await userEvent.click(screen.getByRole("button", { name: "Save as annotation" }));
  expect(await screen.findByRole("button", { name: "Saving annotation…" })).toBeDisabled();
  finish();

  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(body).toEqual({ open_document_id: "doc-1", open_page: 3 });
});

test.each([
  [saved, "Saved on page 12"],
  [{ ...saved, document_id: "doc-2" }, "Saved on page 12 of Biology.pdf"],
  [{ ...saved, file_type: "slides" as const }, "Saved on slide 12"],
])("says where the reply was saved", (annotation, label) => {
  renderWithQueryClient(button(annotation));

  expect(screen.getByRole("button", { name: label })).toBeDisabled();
});

test("shows why a reply can't be saved", async () => {
  server.use(
    http.post(`${API_URL}/messages/message-1/annotation`, () =>
      HttpResponse.json({ detail: "The document was deleted." }, { status: 409 }),
    ),
  );
  renderWithQueryClient(button(null));

  await userEvent.click(screen.getByRole("button", { name: "Save as annotation" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("The document was deleted.");
  expect(screen.getByRole("button", { name: "Save as annotation" })).toBeEnabled();
});
