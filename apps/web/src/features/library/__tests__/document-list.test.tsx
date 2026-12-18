import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { DocumentList } from "../components/document-list";

test("shows the user's documents", async () => {
  renderWithQueryClient(<DocumentList />);

  expect(await screen.findByRole("link", { name: "Biology notes.pdf" })).toHaveAttribute("href", "/documents/doc-1");
  expect(screen.getByText("Index ready")).toBeInTheDocument();
});

test("shows a clear button whenever the search has text", async () => {
  renderWithQueryClient(<DocumentList />);
  await screen.findByText("Biology notes.pdf");
  expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();

  const searchbox = screen.getByRole("searchbox", { name: "Search documents" });
  await userEvent.type(searchbox, "history");
  await userEvent.tab();

  expect(searchbox).not.toHaveFocus();
  expect(screen.getByRole("button", { name: "Clear search" })).toBeInTheDocument();
});

test("clearing the search shows every document again", async () => {
  renderWithQueryClient(<DocumentList />);
  await screen.findByText("Biology notes.pdf");
  const searchbox = screen.getByRole("searchbox", { name: "Search documents" });
  await userEvent.type(searchbox, "history");
  expect(screen.queryByText("Biology notes.pdf")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Clear search" }));

  expect(searchbox).toHaveValue("");
  expect(searchbox).toHaveFocus();
  expect(screen.getByText("Biology notes.pdf")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
});

test("shows the display name instead of the file name", async () => {
  const renamed = makeDocument({ display_name: "Week 3 reading" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([renamed])));
  renderWithQueryClient(<DocumentList />);

  expect(await screen.findByRole("link", { name: "Week 3 reading" })).toBeInTheDocument();
  expect(screen.queryByText("Biology notes.pdf")).not.toBeInTheDocument();
});

function serveRenames() {
  let current = makeDocument();
  const sentBodies: unknown[] = [];
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json([current])),
    http.patch(`${API_URL}/documents/doc-1`, async ({ request }) => {
      const body = (await request.json()) as { display_name: string };
      sentBodies.push(body);
      current = makeDocument({ display_name: body.display_name });
      return HttpResponse.json(current);
    }),
  );
  return sentBodies;
}

function titleField(name = "Biology notes.pdf") {
  return screen.findByRole("textbox", { name: `Name of ${name}` });
}

test("clicking the title edits it in place, and Enter saves", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<DocumentList />);
  const title = await titleField();

  await userEvent.click(title);
  await userEvent.clear(title);
  await userEvent.type(title, "  Cell biology  {Enter}");

  expect(await titleField("Cell biology")).toHaveValue("Cell biology");
  expect(sentBodies).toEqual([{ display_name: "Cell biology" }]);
  expect(screen.getByRole("link", { name: "Cell biology" })).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("clicking away saves the new name", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<DocumentList />);
  const title = await titleField();

  await userEvent.click(title);
  await userEvent.type(title, " v2");
  await userEvent.click(document.body);

  expect(await titleField("Biology notes.pdf v2")).toBeInTheDocument();
  expect(sentBodies).toEqual([{ display_name: "Biology notes.pdf v2" }]);
});

test("Escape puts the old name back without saving", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<DocumentList />);
  const title = await titleField();

  await userEvent.click(title);
  await userEvent.type(title, " draft{Escape}");

  expect(title).toHaveValue("Biology notes.pdf");
  expect(title).not.toHaveFocus();
  expect(sentBodies).toEqual([]);
});

test("leaving the title unchanged sends nothing", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<DocumentList />);

  await userEvent.click(await titleField());
  await userEvent.keyboard("{Enter}");

  expect(sentBodies).toEqual([]);
});

test("the pencil button selects the title for editing", async () => {
  serveRenames();
  renderWithQueryClient(<DocumentList />);
  const title = (await titleField()) as HTMLInputElement;

  await userEvent.click(screen.getByRole("button", { name: "Rename Biology notes.pdf" }));

  expect(title).toHaveFocus();
  expect(title.selectionStart).toBe(0);
  expect(title.selectionEnd).toBe("Biology notes.pdf".length);
});

test("undo puts the name from before the last rename back, then goes away", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<DocumentList />);
  expect(screen.queryByRole("button", { name: /Undo rename/ })).not.toBeInTheDocument();
  const title = await titleField();
  await userEvent.click(title);
  await userEvent.clear(title);
  await userEvent.type(title, "Cell biology{Enter}");
  await titleField("Cell biology");

  await userEvent.click(screen.getByRole("button", { name: "Undo rename, back to Biology notes.pdf" }));

  expect(await titleField("Biology notes.pdf")).toBeInTheDocument();
  expect(sentBodies).toEqual([{ display_name: "Cell biology" }, { display_name: "Biology notes.pdf" }]);
  expect(screen.queryByRole("button", { name: /Undo rename/ })).not.toBeInTheDocument();
});

test("does not save an empty name", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<DocumentList />);
  const title = await titleField();

  await userEvent.click(title);
  await userEvent.clear(title);
  await userEvent.keyboard("{Enter}");

  expect(await screen.findByRole("alert")).toHaveTextContent("Enter a name.");
  expect(sentBodies).toEqual([]);
});

test("shows the server's message when renaming fails", async () => {
  server.use(
    http.patch(`${API_URL}/documents/doc-1`, () =>
      HttpResponse.json({ detail: "Document not found." }, { status: 404 }),
    ),
  );
  renderWithQueryClient(<DocumentList />);
  const title = await titleField();

  await userEvent.click(title);
  await userEvent.type(title, " v2{Enter}");

  expect(await screen.findByRole("alert")).toHaveTextContent("Document not found.");
  expect(title).toHaveValue("Biology notes.pdf v2");
});

test("searches and sorts by display name", async () => {
  const essay = makeDocument({ id: "doc-2", title: "zz.txt", display_name: "Algebra essay", file_type: "text" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<DocumentList />);
  await screen.findByText("Algebra essay");

  await userEvent.click(screen.getByRole("button", { name: "Sort documents: Newest uploaded" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Name A–Z" }));
  const names = screen.getAllByRole("link").map((link) => link.textContent);
  expect(names).toEqual(["Algebra essay", "Biology notes.pdf"]);

  await userEvent.type(screen.getByRole("searchbox", { name: "Search documents" }), "zz");
  expect(screen.queryByText("Algebra essay")).not.toBeInTheDocument();
});

test("filters documents by name", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "History essay.txt", file_type: "text" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<DocumentList />);
  await screen.findByText("History essay.txt");

  await userEvent.type(screen.getByRole("searchbox", { name: "Search documents" }), "history");

  expect(screen.queryByText("Biology notes.pdf")).not.toBeInTheDocument();
  expect(screen.getByText("History essay.txt")).toBeInTheDocument();
});

test("filters documents by file type", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "History essay.txt", file_type: "text" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<DocumentList />);
  await screen.findByText("History essay.txt");

  await userEvent.click(screen.getByRole("button", { name: "File type: All files" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Text" }));

  expect(screen.queryByText("Biology notes.pdf")).not.toBeInTheDocument();
  expect(screen.getByText("History essay.txt")).toBeInTheDocument();
});

test("sorts documents by name", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "Algebra.txt", file_type: "text" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<DocumentList />);
  await screen.findByText("Algebra.txt");

  await userEvent.click(screen.getByRole("button", { name: "Sort documents: Newest uploaded" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Name A–Z" }));

  const titles = screen.getAllByRole("link").map((link) => link.textContent);
  expect(titles).toEqual(["Algebra.txt", "Biology notes.pdf"]);
});

test("retries failed indexing", async () => {
  const failed = makeDocument({ index_status: "failed", index_error: "No text could be found in this file." });
  const queued = makeDocument({ index_status: "queued" });
  let hasRetried = false;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json([hasRetried ? queued : failed])),
    http.post(`${API_URL}/documents/doc-1/index/retry`, () => {
      hasRetried = true;
      return HttpResponse.json(queued);
    }),
  );
  renderWithQueryClient(<DocumentList />);
  expect(await screen.findByText("No text could be found in this file.")).toBeInTheDocument();
  expect(screen.getByRole("status", { name: "Indexing failed" })).toBeInTheDocument();
  expect(screen.queryByText("Re-index")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Re-index Biology notes.pdf" }));

  expect(await screen.findByText("Indexing queued")).toBeInTheDocument();
});

test("re-indexes a ready document", async () => {
  const ready = makeDocument({ index_status: "ready" });
  const queued = makeDocument({ index_status: "queued" });
  let hasRetried = false;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json([hasRetried ? queued : ready])),
    http.post(`${API_URL}/documents/doc-1/index/retry`, () => {
      hasRetried = true;
      return HttpResponse.json(queued);
    }),
  );
  renderWithQueryClient(<DocumentList />);
  expect(await screen.findByText("Index ready")).toBeInTheDocument();
  expect(screen.getByRole("status", { name: "Index ready" })).toHaveAttribute("title", "Index ready");

  await userEvent.click(screen.getByRole("button", { name: "Re-index Biology notes.pdf" }));

  expect(await screen.findByText("Indexing queued")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /index Biology notes.pdf/i })).not.toBeInTheDocument();
});

test.each(["queued", "processing"] as const)("offers no re-index while indexing is %s", async (status) => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument({ index_status: status })])));
  renderWithQueryClient(<DocumentList />);

  expect(await screen.findByText("Biology notes.pdf")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /index Biology notes.pdf/i })).not.toBeInTheDocument();
});

test("deletes a document after confirming", async () => {
  let isDeleted = false;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json(isDeleted ? [] : [makeDocument()])),
    http.delete(`${API_URL}/documents/doc-1`, () => {
      isDeleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderWithQueryClient(<DocumentList />);

  await userEvent.click(await screen.findByRole("button", { name: "Delete Biology notes.pdf" }));
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("No documents yet.")).toBeInTheDocument();
});

test("keeps the document when deleting is cancelled", async () => {
  renderWithQueryClient(<DocumentList />);

  await userEvent.click(await screen.findByRole("button", { name: "Delete Biology notes.pdf" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
});

test("shows an error when the library can't load", async () => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json({ detail: "Down" }, { status: 503 })));

  renderWithQueryClient(<DocumentList />);

  expect(await screen.findByText("Couldn’t load your library.")).toBeInTheDocument();
});

test("filters documents to slides", async () => {
  const deck = makeDocument({ id: "doc-2", display_name: "Lecture 9", file_type: "slides" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), deck])));
  renderWithQueryClient(<DocumentList />);
  await screen.findByText("Lecture 9");

  await userEvent.click(screen.getByRole("button", { name: "File type: All files" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Slides" }));

  expect(screen.queryByText("Biology notes.pdf")).not.toBeInTheDocument();
  expect(screen.getByText("Lecture 9")).toBeInTheDocument();
});
