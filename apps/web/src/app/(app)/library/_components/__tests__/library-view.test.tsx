import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { createQueryClient } from "@/lib/react-query";
import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { LibraryView } from "../library-view";

const biologyInCourse = { id: "doc-1", display_name: "Biology notes.pdf", file_type: "pdf" as const };

afterEach(() => {
  localStorage.clear();
});

async function openSearch() {
  await userEvent.click(screen.getByRole("button", { name: "Search documents" }));
  return screen.getByRole("searchbox", { name: "Search documents" });
}

async function openFilters() {
  await userEvent.click(screen.getByRole("button", { name: /^Sort and filter/ }));
  return within(screen.getByRole("dialog", { name: "Sort and filter" }));
}

function serveOneCourse() {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ documents: [biologyInCourse] })])));
}

test("shows the user's documents", async () => {
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByRole("link", { name: "Biology notes.pdf" })).toHaveAttribute("href", "/documents/doc-1");
});

test("opens on the shelf, grouping documents by course", async () => {
  serveOneCourse();
  renderWithQueryClient(<LibraryView />);

  const row = await screen.findByRole("list", { name: "Linear Algebra" });

  expect(within(row).getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Linear Algebra" })).toHaveAttribute("href", "/courses/course-1");
  expect(screen.getByRole("tab", { name: "Shelf" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("region", { name: "Documents" })).toBeInTheDocument();
});

test("puts Unsorted on a row of its own", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ name: "Unsorted", is_unsorted: true })])));
  renderWithQueryClient(<LibraryView />);

  const row = await screen.findByRole("list", { name: "Unsorted" });

  expect(within(row).getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
});

test("remembers the chosen view", async () => {
  const firstRender = renderWithQueryClient(<LibraryView />);
  await screen.findByRole("link", { name: "Biology notes.pdf" });

  await userEvent.click(screen.getByRole("tab", { name: "Stacks" }));

  expect(localStorage.getItem("library-view")).toBe("stacks");
  firstRender.unmount();
  renderWithQueryClient(<LibraryView />);
  expect(await screen.findByRole("tab", { name: "Stacks" })).toHaveAttribute("aria-selected", "true");
});

test("falls back to the shelf for an unknown saved view", async () => {
  localStorage.setItem("library-view", "grid");
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByRole("tab", { name: "Shelf" })).toHaveAttribute("aria-selected", "true");
});

test("shows every document when courses fail to load", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json({ detail: "Down" }, { status: 503 })));
  renderWithQueryClient(<LibraryView />);

  const row = await screen.findByRole("list", { name: "Documents" });

  expect(within(row).getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
  expect(await screen.findByText("Couldn’t load your courses.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

test("invites the first upload when the library is empty", async () => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([])));
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByText("Upload your first document")).toBeInTheDocument();
  expect(screen.getByText("PDF or PowerPoint, up to 25 MB each.")).toBeInTheDocument();
});

test("says so when nothing matches the search", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByRole("link", { name: "Biology notes.pdf" });

  await userEvent.type(await openSearch(), "zzz");

  expect(screen.getByText("No matching documents")).toBeInTheDocument();
});

test("shows a clear button whenever the search has text", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");
  expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();

  const searchbox = await openSearch();
  await userEvent.type(searchbox, "history");
  await userEvent.tab();

  expect(searchbox).not.toHaveFocus();
  expect(screen.getByRole("button", { name: "Clear search" })).toBeInTheDocument();
});

test("clearing the search shows every document again", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");
  const searchbox = await openSearch();
  await userEvent.type(searchbox, "history");
  expect(screen.queryByText("Biology notes")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Clear search" }));

  expect(searchbox).toHaveValue("");
  expect(searchbox).toHaveFocus();
  expect(screen.getByText("Biology notes")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
});

test("shows the display name instead of the file name", async () => {
  const renamed = makeDocument({ display_name: "Week 3 reading" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([renamed])));
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByRole("link", { name: "Week 3 reading" })).toBeInTheDocument();
  expect(screen.queryByText("Biology notes")).not.toBeInTheDocument();
});

test("searches and sorts by display name", async () => {
  const essay = makeDocument({ id: "doc-2", title: "zz.pptx", display_name: "Algebra essay", file_type: "slides" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Algebra essay");

  await userEvent.click((await openFilters()).getByRole("button", { name: "Name A–Z" }));
  const names = screen.getAllByRole("link").map((link) => link.getAttribute("aria-label"));
  expect(names).toEqual(["Algebra essay", "Biology notes.pdf"]);

  await userEvent.type(await openSearch(), "zz");
  expect(screen.queryByText("Algebra essay")).not.toBeInTheDocument();
});

test.each([
  { fileType: "slides", displayName: "History essay.pptx", shown: "History essay", chip: "Slides" },
  { fileType: "slides", displayName: "Lecture 9", shown: "Lecture 9", chip: "Slides" },
] as const)("filters documents to $fileType", async ({ fileType, displayName, shown, chip }) => {
  const other = makeDocument({ id: "doc-2", display_name: displayName, file_type: fileType });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), other])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText(shown);

  await userEvent.click((await openFilters()).getByRole("button", { name: chip }));

  expect(screen.queryByText("Biology notes")).not.toBeInTheDocument();
  expect(screen.getByText(shown)).toBeInTheDocument();
});

test("pressing a file type again shows every type", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "History essay.pptx", file_type: "slides" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("History essay");

  const filters = await openFilters();
  await userEvent.click(filters.getByRole("button", { name: "Slides" }));
  await userEvent.click(filters.getByRole("button", { name: "Slides" }));

  expect(screen.getByText("Biology notes")).toBeInTheDocument();
});

test("filters documents to one course", async () => {
  const sorted = makeCourse({ documents: [biologyInCourse] });
  const unsorted = makeCourse({ id: "course-2", name: "Unsorted", is_unsorted: true });
  const loose = makeDocument({ id: "doc-2", display_name: "Loose page", course_id: "course-2" });
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), loose])),
    http.get(`${API_URL}/courses`, () => HttpResponse.json([sorted, unsorted])),
  );
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Loose page");

  const filters = await openFilters();
  await userEvent.click(filters.getByRole("button", { name: "Linear Algebra" }));
  expect(screen.queryByText("Loose page")).not.toBeInTheDocument();
  expect(screen.getByText("Biology notes")).toBeInTheDocument();

  await userEvent.click(filters.getByRole("button", { name: "Unsorted" }));
  expect(screen.getByText("Loose page")).toBeInTheDocument();
  expect(screen.queryByText("Biology notes")).not.toBeInTheDocument();
});

test("deleting a course's last document says the course goes too and clears its filter", async () => {
  let documents = [makeDocument(), makeDocument({ id: "doc-2", display_name: "Essay", course_id: "course-2" })];
  let courses = [makeCourse(), makeCourse({ id: "course-2", name: "History" })];
  let confirmation: string | null = null;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json(documents)),
    http.get(`${API_URL}/courses`, () => HttpResponse.json(courses)),
    http.delete(`${API_URL}/documents/doc-1`, ({ request }) => {
      confirmation = new URL(request.url).searchParams.get("confirm_emptied");
      documents = documents.slice(1);
      courses = courses.slice(1);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const list = await openList();
  await userEvent.click((await openFilters()).getByRole("button", { name: "Linear Algebra" }));

  await userEvent.click(within(list).getByRole("button", { name: "Expand Biology notes.pdf" }));
  await userEvent.click(within(list).getByRole("button", { name: "Delete" }));
  const dialog = screen.getByRole("dialog", { name: "Delete document?" });
  expect(dialog).toHaveTextContent("“Linear Algebra” has no other documents, so the course is deleted too.");
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

  expect(await screen.findByRole("textbox", { name: "Name of Essay" })).toBeInTheDocument();
  expect(confirmation).toBe("true");
});

async function openStacks() {
  renderWithQueryClient(<LibraryView />);
  await userEvent.click(await screen.findByRole("tab", { name: "Stacks" }));
}

test("stacks link each course to its page and show its count", async () => {
  serveOneCourse();
  await openStacks();

  const card = within(screen.getByRole("list", { name: "Courses" })).getByRole("listitem");

  expect(within(card).getByRole("link", { name: "Linear Algebra" })).toHaveAttribute("href", "/courses/course-1");
  expect(within(card).getByText("1 document")).toBeInTheDocument();
  expect(within(card).getByTitle("Biology notes.pdf")).toBeInTheDocument();
});

test("opens on the shelf when browser storage is unavailable", async () => {
  const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("Storage is disabled");
  });
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByRole("tab", { name: "Shelf" })).toHaveAttribute("aria-selected", "true");
  getItem.mockRestore();
});

test("stacks show courses that match the search by name", async () => {
  serveOneCourse();
  await openStacks();

  await userEvent.type(await openSearch(), "linear");

  expect(screen.getByRole("link", { name: /Linear Algebra/ })).toBeInTheDocument();
});

test("shows an error when the library can't load", async () => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json({ detail: "Down" }, { status: 503 })));

  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByText("Couldn’t load your library.")).toBeInTheDocument();
});

test("a course with no documents gets no filter", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ id: "empty" })])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");

  expect((await openFilters()).queryByRole("group", { name: "Course" })).not.toBeInTheDocument();
});

async function openList() {
  renderWithQueryClient(<LibraryView />);
  await userEvent.click(await screen.findByRole("tab", { name: "List" }));
  return screen.getByRole("list", { name: "Documents" });
}

test("the list shows sorted documents without numbers or reorder grips", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "Algebra essay", created_at: "2026-10-01T10:00:00Z" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([essay, makeDocument()])));

  const list = await openList();

  const names = within(list).getAllByRole("textbox").map((field) => (field as HTMLTextAreaElement).value);
  expect(names).toEqual(["Biology notes.pdf", "Algebra essay"]);
  expect(within(list).queryByRole("button", { name: /Reorder/ })).not.toBeInTheDocument();
  expect(within(list).queryByText("01")).not.toBeInTheDocument();
  expect(localStorage.getItem("library-view")).toBe("list");
});

test("reopens on the list when it was the last view", async () => {
  localStorage.setItem("library-view", "list");
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByRole("tab", { name: "List" })).toHaveAttribute("aria-selected", "true");
});

test("opening a list row shows its contents and actions", async () => {
  server.use(
    http.get(`${API_URL}/documents/doc-1/sections`, () =>
      HttpResponse.json([{ id: "s1", title: "Cells", level: 1, start_page: 3, end_page: 5, children: [] }]),
    ),
  );
  const list = await openList();

  await userEvent.click(within(list).getByRole("button", { name: "Expand Biology notes.pdf" }));

  expect(await within(list).findByRole("link", { name: /Cells/ })).toHaveAttribute("href", "/documents/doc-1?sourcePage=3");
  expect(within(list).getByRole("link", { name: "Open" })).toHaveAttribute("href", "/documents/doc-1");
  expect(within(list).queryByRole("button", { name: "Remove from course" })).not.toBeInTheDocument();
});

test("downloads the uploaded PDF with the current document name and a PDF extension", async () => {
  const bytes = new Uint8Array([37, 80, 68, 70]);
  server.use(
    http.get(`${API_URL}/documents`, () =>
      HttpResponse.json([makeDocument({ display_name: "Cell Biology", file_size: bytes.length, index_status: "queued" })]),
    ),
    http.get("https://files.example.com/document", () => HttpResponse.arrayBuffer(bytes.buffer)),
  );
  const createObjectURL = vi.fn(() => "blob:http://localhost/document");
  const clicked = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = vi.fn();
  });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicked(this.download);
  });

  try {
    const list = await openList();
    await userEvent.click(within(list).getByRole("button", { name: "Expand Cell Biology" }));
    await userEvent.click(within(list).getByRole("button", { name: "Download document" }));

    await waitFor(() => expect(clicked).toHaveBeenCalledWith("Cell Biology.pdf"));
    expect(createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ size: bytes.length, type: "application/pdf" }));
  } finally {
    click.mockRestore();
    vi.unstubAllGlobals();
  }
});

test("deletes a document from the list after confirming", async () => {
  let documents = [makeDocument(), makeDocument({ id: "doc-2", display_name: "Essay" })];
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json(documents)),
    http.delete(`${API_URL}/documents/doc-1`, () => {
      documents = documents.filter((document) => document.id !== "doc-1");
      return new HttpResponse(null, { status: 204 });
    }),
  );
  const list = await openList();

  await userEvent.click(within(list).getByRole("button", { name: "Expand Biology notes.pdf" }));
  await userEvent.click(within(list).getByRole("button", { name: "Delete" }));
  const dialog = screen.getByRole("dialog", { name: "Delete document?" });
  expect(documents).toHaveLength(2);
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

  await waitFor(() => expect(screen.queryByRole("textbox", { name: "Name of Biology notes.pdf" })).not.toBeInTheDocument());
  expect(screen.getByRole("textbox", { name: "Name of Essay" })).toBeInTheDocument();
});

test("a list row with an unfinished upload can be checked but not opened", async () => {
  const pending = makeDocument({ upload_status: "pending", index_status: null });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([pending])));
  const list = await openList();

  await userEvent.click(within(list).getByRole("button", { name: "Expand Biology notes.pdf" }));

  expect(within(list).getByRole("button", { name: "Check upload" })).toBeInTheDocument();
  expect(within(list).queryByRole("button", { name: "Download document" })).not.toBeInTheDocument();
  expect(within(list).queryByRole("link")).not.toBeInTheDocument();
});

test("a failed refresh keeps the library on screen", async () => {
  serveOneCourse();
  const queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <LibraryView />
    </QueryClientProvider>,
  );
  await screen.findByRole("list", { name: "Linear Algebra" });
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json({}, { status: 503 })),
    http.get(`${API_URL}/courses`, () => HttpResponse.json({}, { status: 503 })),
  );

  await act(() => queryClient.invalidateQueries());

  expect(queryClient.getQueryState(["documents"])?.status).toBe("error");
  expect(screen.getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("starts with only the view tabs and two closed buttons", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");

  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Active filters" })).not.toBeInTheDocument();
  expect(screen.queryByText("1 document")).not.toBeInTheDocument();
});

test("an active filter stays visible as a tag that removes it", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "History essay.pptx", file_type: "slides" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("History essay");
  await userEvent.click((await openFilters()).getByRole("button", { name: "Slides" }));
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Remove filter: Slides" }));

  expect(screen.getByText("Biology notes")).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Active filters" })).not.toBeInTheDocument();
});

test("remembers the sort order but not the search", async () => {
  const firstRender = renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");
  await userEvent.click((await openFilters()).getByRole("button", { name: "Name A–Z" }));
  await userEvent.type(await openSearch(), "zzz");
  firstRender.unmount();

  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByText("Biology notes")).toBeInTheDocument();
  expect((await openFilters()).getByRole("button", { name: "Name A–Z" })).toHaveAttribute("aria-pressed", "true");
});

test("search folds away when left empty, and Escape clears it", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");

  await openSearch();
  await userEvent.click(document.body);
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();

  await userEvent.type(await openSearch(), "zzz{Escape}");
  expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  expect(screen.getByText("Biology notes")).toBeInTheDocument();
});
