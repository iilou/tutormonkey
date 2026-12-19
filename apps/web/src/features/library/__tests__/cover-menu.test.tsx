import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";

import { API_URL, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { useDocuments } from "../api/get-documents";
import { DocumentCover } from "../components/document-cover";

function CoversHarness() {
  const documentsQuery = useDocuments();
  return (
    <div role="list">
      {documentsQuery.data?.map((document) => (
        <DocumentCover key={document.id} document={document} />
      ))}
    </div>
  );
}

async function openActions(name = "Biology notes.pdf") {
  await userEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
}

function menuItemNames() {
  return screen.getAllByRole("menuitem").map((item) => item.textContent);
}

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

async function startRename(name = "Biology notes.pdf") {
  await openActions(name);
  await userEvent.click(screen.getByRole("menuitem", { name: "Rename" }));
  return screen.getByRole("textbox", { name: `Name of ${name}` });
}

test("offers rename, re-index and delete for a ready document", async () => {
  renderWithQueryClient(<CoversHarness />);

  await openActions();

  expect(menuItemNames()).toEqual(["Rename", "Re-index", "Delete"]);
});

test("offers check upload for a pending upload, and no re-index", async () => {
  const pending = makeDocument({ upload_status: "pending", index_status: null });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([pending])));
  renderWithQueryClient(<CoversHarness />);

  await openActions();

  expect(menuItemNames()).toEqual(["Rename", "Check upload", "Delete"]);
});

test.each(["queued", "processing"] as const)("offers no re-index while indexing is %s", async (status) => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument({ index_status: status })])));
  renderWithQueryClient(<CoversHarness />);

  await openActions();

  expect(menuItemNames()).toEqual(["Rename", "Delete"]);
});

test("re-index posts a retry and the pill turns to queued", async () => {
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
  renderWithQueryClient(<CoversHarness />);
  expect(await screen.findByRole("status")).toHaveAttribute("title", "No text could be found in this file.");

  await openActions();
  await userEvent.click(screen.getByRole("menuitem", { name: "Re-index" }));

  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("queued"));
});

test("check upload asks the server to look for the file", async () => {
  const pending = makeDocument({ upload_status: "pending", index_status: null });
  let wasChecked = false;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json([pending])),
    http.post(`${API_URL}/documents/doc-1/complete`, () => {
      wasChecked = true;
      return HttpResponse.json(makeDocument({ index_status: "queued" }));
    }),
  );
  renderWithQueryClient(<CoversHarness />);

  await openActions();
  await userEvent.click(screen.getByRole("menuitem", { name: "Check upload" }));

  await waitFor(() => expect(wasChecked).toBe(true));
});

test("delete asks first and removes the document", async () => {
  let isDeleted = false;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json(isDeleted ? [] : [makeDocument()])),
    http.delete(`${API_URL}/documents/doc-1`, () => {
      isDeleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderWithQueryClient(<CoversHarness />);

  await openActions();
  await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("“Biology notes.pdf”, its chats and its annotations are removed permanently.");
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(screen.queryByRole("link", { name: "Biology notes.pdf" })).not.toBeInTheDocument());
  expect(isDeleted).toBe(true);
});

test("cancelling the delete keeps the document", async () => {
  renderWithQueryClient(<CoversHarness />);

  await openActions();
  await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
});

test("rename puts the name field on the cover, focused and selected", async () => {
  serveRenames();
  renderWithQueryClient(<CoversHarness />);

  const field = (await startRename()) as HTMLInputElement;

  expect(field).toHaveFocus();
  expect(field.selectionStart).toBe(0);
  expect(field.selectionEnd).toBe("Biology notes.pdf".length);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
});

test("Enter saves the trimmed name and the cover shows it", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();

  await userEvent.clear(field);
  await userEvent.type(field, "  Cell biology  {Enter}");

  expect(await screen.findByRole("link", { name: "Cell biology" })).toBeInTheDocument();
  expect(sentBodies).toEqual([{ display_name: "Cell biology" }]);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

test("clicking away saves the new name", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();

  await userEvent.type(field, " v2");
  await userEvent.click(document.body);

  expect(await screen.findByRole("link", { name: "Biology notes.pdf v2" })).toBeInTheDocument();
  expect(sentBodies).toEqual([{ display_name: "Biology notes.pdf v2" }]);
});

test("Escape puts the old name back without saving", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();

  await userEvent.type(field, " draft{Escape}");

  expect(screen.getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
  expect(sentBodies).toEqual([]);
});

test("leaving the name unchanged sends nothing", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<CoversHarness />);
  await startRename();

  await userEvent.keyboard("{Enter}");

  expect(screen.getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
  expect(sentBodies).toEqual([]);
});

test("does not save an empty name", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();

  await userEvent.clear(field);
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
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();

  await userEvent.type(field, " v2{Enter}");

  expect(await screen.findByRole("alert")).toHaveTextContent("Document not found.");
  expect(field).toHaveValue("Biology notes.pdf v2");
});

test("after a rename the menu offers undo, which puts the old name back", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();
  await userEvent.clear(field);
  await userEvent.type(field, "Cell biology{Enter}");
  await screen.findByRole("link", { name: "Cell biology" });

  await openActions("Cell biology");
  await userEvent.click(screen.getByRole("menuitem", { name: "Undo rename, back to Biology notes.pdf" }));

  expect(await screen.findByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
  expect(sentBodies).toEqual([{ display_name: "Cell biology" }, { display_name: "Biology notes.pdf" }]);
  await openActions();
  expect(menuItemNames()).toEqual(["Rename", "Re-index", "Delete"]);
});

test("right-click opens the same menu", async () => {
  renderWithQueryClient(<CoversHarness />);

  fireEvent.contextMenu(await screen.findByRole("link", { name: "Biology notes.pdf" }), { clientX: 40, clientY: 40 });

  expect(menuItemNames()).toEqual(["Rename", "Re-index", "Delete"]);
});

test("right-click during a rename does not open the menu", async () => {
  serveRenames();
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();

  fireEvent.contextMenu(field, { clientX: 40, clientY: 40 });

  expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
});

test("the actions button stays visible on touch screens", async () => {
  renderWithQueryClient(<CoversHarness />);

  expect(await screen.findByRole("button", { name: "Actions for Biology notes.pdf" })).toHaveClass(
    "pointer-coarse:opacity-100",
  );
});

test("a failed undo says why", async () => {
  const sentBodies = serveRenames();
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();
  await userEvent.clear(field);
  await userEvent.type(field, "Cell biology{Enter}");
  await screen.findByRole("link", { name: "Cell biology" });
  server.use(
    http.patch(`${API_URL}/documents/doc-1`, () =>
      HttpResponse.json({ detail: "Document not found." }, { status: 404 }),
    ),
  );

  await openActions("Cell biology");
  await userEvent.click(screen.getByRole("menuitem", { name: "Undo rename, back to Biology notes.pdf" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Document not found.");
  expect(sentBodies).toEqual([{ display_name: "Cell biology" }]);
});

test("the cover shows the new name as soon as the rename is saved", async () => {
  let documentsCalls = 0;
  server.use(
    http.get(`${API_URL}/documents`, async () => {
      documentsCalls += 1;
      if (documentsCalls > 1) {
        await delay("infinite");
      }
      return HttpResponse.json([makeDocument()]);
    }),
    http.patch(`${API_URL}/documents/doc-1`, () => HttpResponse.json(makeDocument({ display_name: "Cell biology" }))),
  );
  renderWithQueryClient(<CoversHarness />);
  const field = await startRename();

  await userEvent.clear(field);
  await userEvent.type(field, "Cell biology{Enter}");

  expect(await screen.findByRole("link", { name: "Cell biology" })).toBeInTheDocument();
});
