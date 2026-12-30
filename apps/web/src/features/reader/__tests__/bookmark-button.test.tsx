import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Bookmark } from "@/types/api";

import { BookmarkButton } from "../components/bookmark-button";
import { DocumentIdContext } from "../hooks/use-document-id";

const URL = `${API_URL}/documents/doc-1/bookmark`;

function serveBookmark(initial: Bookmark | null) {
  const stored = { bookmark: initial };
  server.use(
    http.get(URL, () => HttpResponse.json(stored.bookmark)),
    http.put(URL, async ({ request }) => {
      stored.bookmark = (await request.json()) as Bookmark;
      return HttpResponse.json(stored.bookmark);
    }),
    http.delete(URL, () => {
      stored.bookmark = null;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return stored;
}

function renderButton(page: number, offset: number) {
  renderWithQueryClient(
    <DocumentIdContext value="doc-1">
      <BookmarkButton unit="page" page={page} spot={{ current: { page, offset } }} />
    </DocumentIdContext>,
  );
}

const saved = () =>
  waitFor(() => expect(screen.getByRole("button", { name: "Remove bookmark" })).toHaveAttribute("aria-busy", "false"));

async function press(name: string) {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}

test("saves the current spot, then removes it from the same page", async () => {
  const stored = serveBookmark(null);
  renderButton(70, 0.4);

  await press("Bookmark this page");
  expect(await screen.findByRole("button", { name: "Remove bookmark" })).toHaveAttribute("aria-pressed", "true");
  expect(stored.bookmark).toEqual({ page: 70, page_offset: 0.4 });
  await saved();

  await press("Remove bookmark");
  expect(await screen.findByRole("button", { name: "Bookmark this page" })).toHaveAttribute("aria-pressed", "false");
  expect(stored.bookmark).toBeNull();
});

test("pressing it on another page moves the bookmark there", async () => {
  const stored = serveBookmark({ page: 3, page_offset: 0 });
  renderButton(70, -1.7);

  await press("Move bookmark to this page");

  expect(await screen.findByRole("button", { name: "Remove bookmark" })).toBeInTheDocument();
  expect(stored.bookmark).toEqual({ page: 70, page_offset: -1 });
});

test("a failed save says so and leaves the page unmarked", async () => {
  serveBookmark(null);
  server.use(http.put(URL, () => HttpResponse.json({ detail: "Document not found." }, { status: 404 })));
  renderButton(70, 0);

  await press("Bookmark this page");

  expect(await screen.findByText("Document not found.")).toBeInTheDocument();
  const button = screen.getByRole("button", { name: "Bookmark this page" });
  expect(button).toHaveAttribute("aria-pressed", "false");
  await waitFor(() => expect(button).toHaveAttribute("aria-busy", "false"));
});

test("can't overwrite a bookmark that failed to load", async () => {
  const failed = vi.fn();
  server.use(
    http.get(URL, () => {
      failed();
      return HttpResponse.json({}, { status: 500 });
    }),
  );
  renderButton(70, 0);

  await waitFor(() => expect(failed).toHaveBeenCalled());
  expect(screen.getByRole("button", { name: "Bookmark this page" })).toBeDisabled();
});

test("shows that it is saving before it settles", async () => {
  serveBookmark(null);
  renderButton(70, 0);

  await press("Bookmark this page");

  expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  await saved();
});
