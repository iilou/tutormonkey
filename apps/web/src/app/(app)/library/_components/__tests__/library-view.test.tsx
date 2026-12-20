import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { LibraryView } from "../library-view";

const biologyInCourse = { id: "doc-1", display_name: "Biology notes.pdf", file_type: "pdf" as const };

afterEach(() => {
  localStorage.clear();
});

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

test("puts documents in no course on a row of their own", async () => {
  renderWithQueryClient(<LibraryView />);

  const row = await screen.findByRole("list", { name: "Not in a course" });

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

  const row = await screen.findByRole("list", { name: "Not in a course" });

  expect(within(row).getByRole("link", { name: "Biology notes.pdf" })).toBeInTheDocument();
  expect(await screen.findByText("Couldn’t load your courses.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Retry courses" })).toBeInTheDocument();
});

test("counts documents on the shelf", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByRole("link", { name: "Biology notes.pdf" });

  expect(screen.getByText("1 document")).toBeInTheDocument();
});

test("invites the first upload when the library is empty", async () => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([])));
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByText("Upload your first document")).toBeInTheDocument();
  expect(screen.getByText("PDF, slides or text, up to 25 MB each.")).toBeInTheDocument();
});

test("says so when nothing matches the search", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByRole("link", { name: "Biology notes.pdf" });

  await userEvent.type(screen.getByRole("searchbox", { name: "Search documents" }), "zzz");

  expect(screen.getByText("No matching documents.")).toBeInTheDocument();
});

test("shows a clear button whenever the search has text", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");
  expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();

  const searchbox = screen.getByRole("searchbox", { name: "Search documents" });
  await userEvent.type(searchbox, "history");
  await userEvent.tab();

  expect(searchbox).not.toHaveFocus();
  expect(screen.getByRole("button", { name: "Clear search" })).toBeInTheDocument();
});

test("clearing the search shows every document again", async () => {
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");
  const searchbox = screen.getByRole("searchbox", { name: "Search documents" });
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
  const essay = makeDocument({ id: "doc-2", title: "zz.txt", display_name: "Algebra essay", file_type: "text" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Algebra essay");

  await userEvent.click(screen.getByRole("button", { name: "Sort documents: Newest uploaded" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Name A–Z" }));
  const names = screen.getAllByRole("link").map((link) => link.getAttribute("aria-label"));
  expect(names).toEqual(["Algebra essay", "Biology notes.pdf"]);

  await userEvent.type(screen.getByRole("searchbox", { name: "Search documents" }), "zz");
  expect(screen.queryByText("Algebra essay")).not.toBeInTheDocument();
});

test("filters documents by file type", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "History essay.txt", file_type: "text" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("History essay");

  await userEvent.click(screen.getByRole("button", { name: "Text 1" }));

  expect(screen.queryByText("Biology notes")).not.toBeInTheDocument();
  expect(screen.getByText("History essay")).toBeInTheDocument();
});

test("filters documents to slides", async () => {
  const deck = makeDocument({ id: "doc-2", display_name: "Lecture 9", file_type: "slides" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), deck])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Lecture 9");

  await userEvent.click(screen.getByRole("button", { name: "Slides 1" }));

  expect(screen.queryByText("Biology notes")).not.toBeInTheDocument();
  expect(screen.getByText("Lecture 9")).toBeInTheDocument();
});

test("pressing a file type chip again shows every type", async () => {
  const essay = makeDocument({ id: "doc-2", display_name: "History essay.txt", file_type: "text" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), essay])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("History essay");

  await userEvent.click(screen.getByRole("button", { name: "Text 1" }));
  await userEvent.click(screen.getByRole("button", { name: "Text 1" }));

  expect(screen.getByText("Biology notes")).toBeInTheDocument();
});

test("filters documents to one course, or to those in no course", async () => {
  const loose = makeDocument({ id: "doc-2", display_name: "Loose page" });
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument(), loose])));
  serveOneCourse();
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Loose page");

  await userEvent.click(screen.getByRole("button", { name: "Linear Algebra 1" }));
  expect(screen.queryByText("Loose page")).not.toBeInTheDocument();
  expect(screen.getByText("Biology notes")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Not in a course 1" }));
  expect(screen.getByText("Loose page")).toBeInTheDocument();
  expect(screen.queryByText("Biology notes")).not.toBeInTheDocument();
});

async function openStacks() {
  renderWithQueryClient(<LibraryView />);
  await userEvent.click(await screen.findByRole("tab", { name: "Stacks" }));
}

test("stacks link each course to its page and show its count", async () => {
  serveOneCourse();
  await openStacks();

  const tray = screen.getByRole("link", { name: /Linear Algebra/ });

  expect(tray).toHaveAttribute("href", "/courses/course-1");
  expect(within(tray).getByText("1 document")).toBeInTheDocument();
  expect(within(tray).getByText("Biology notes")).toBeInTheDocument();
});

test("an empty course says so", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ documents: [] })])));
  await openStacks();

  expect(within(screen.getByRole("link", { name: /Linear Algebra/ })).getByText("No documents yet")).toBeInTheDocument();
});

test("the Not in a course stack switches to the shelf and scrolls to its row", async () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  await openStacks();

  await userEvent.click(screen.getByRole("button", { name: /Not in a course/ }));

  expect(screen.getByRole("tab", { name: "Shelf" })).toHaveAttribute("aria-selected", "true");
  const looseHeading = screen.getByRole("heading", { name: /Not in a course/ });
  await waitFor(() => expect(scrollIntoView.mock.contexts).toContain(looseHeading));
  expect(looseHeading).toHaveFocus();
});

test("opens on the shelf when browser storage is unavailable", async () => {
  const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("Storage is disabled");
  });
  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByRole("tab", { name: "Shelf" })).toHaveAttribute("aria-selected", "true");
  getItem.mockRestore();
});

test("counts courses in stacks", async () => {
  serveOneCourse();
  await openStacks();

  expect(screen.getByText("1 course")).toBeInTheDocument();
});

test("stacks show courses that match the search by name", async () => {
  serveOneCourse();
  await openStacks();

  await userEvent.type(screen.getByRole("searchbox", { name: "Search documents" }), "linear");

  expect(screen.getByRole("link", { name: /Linear Algebra/ })).toBeInTheDocument();
});

test("shows an error when the library can't load", async () => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json({ detail: "Down" }, { status: 503 })));

  renderWithQueryClient(<LibraryView />);

  expect(await screen.findByText("Couldn’t load your library.")).toBeInTheDocument();
});

test("a course with no documents gets no filter chip", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ documents: [] })])));
  renderWithQueryClient(<LibraryView />);
  await screen.findByText("Biology notes");

  expect(screen.queryByRole("group", { name: "Course" })).not.toBeInTheDocument();
});
