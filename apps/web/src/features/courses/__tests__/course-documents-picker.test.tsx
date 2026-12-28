import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Course, DocumentMetadata } from "@/types/api";

import { AddDocumentsButton } from "../components/add-documents-button";
import { CourseDocumentsPicker } from "../components/course-documents-picker";

const week = makeDocument({ id: "week", display_name: "Week 1", file_type: "pdf" });
const paging = makeDocument({ id: "paging", display_name: "Paging notes", file_type: "slides", course_id: "course-2" });
const lecture = makeDocument({ id: "lecture", course_id: "course-3", display_name: "Lecture 2", file_type: "slides" });
const draft = makeDocument({ id: "draft", display_name: "Draft", upload_status: "pending" });

const algebra = makeCourse({ documents: [{ id: "week", display_name: "Week 1", file_type: "pdf" }] });
const systems = makeCourse({
  id: "course-2",
  name: "Operating Systems",
  documents: [{ id: "paging", display_name: "Paging notes", file_type: "slides" }],
});

function serveLibrary(documents: DocumentMetadata[]) {
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json(documents)),
    http.get(`${API_URL}/courses`, () => HttpResponse.json([algebra, systems])),
  );
}

async function openPicker() {
  renderWithQueryClient(<AddDocumentsButton course={algebra} />);
  await userEvent.click(await screen.findByRole("button", { name: "Add from library" }));
  const dialog = screen.getByRole("dialog", { name: "Linear Algebra documents" });
  await within(dialog).findByRole("checkbox", { name: /Week 1/ });
  return dialog;
}

beforeEach(() => {
  serveLibrary([week, paging, lecture, draft]);
});

test("opens with the course's documents ticked", async () => {
  const dialog = await openPicker();

  expect(within(dialog).getByRole("checkbox", { name: /Week 1/ })).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: /Lecture 2/ })).not.toBeChecked();
  expect(within(dialog).queryByText("Draft")).not.toBeInTheDocument();
});

test("lists documents by name with their file type", async () => {
  const dialog = await openPicker();

  const rows = within(dialog).getAllByRole("checkbox").map((box) => box.closest("label")?.textContent ?? "");
  expect(rows[0]).toMatch(/^Lecture 2.*slides/);
  expect(rows[1]).toMatch(/^Paging notes.*slides/);
  expect(rows[2]).toMatch(/^Week 1.*pdf/);
});

test("notes the other course a document is in", async () => {
  const dialog = await openPicker();

  const pagingRow = within(dialog).getByRole("checkbox", { name: /Paging notes/ }).closest("label");
  expect(pagingRow).toHaveTextContent("In Operating Systems");
});

test("saves exactly the ticked set", async () => {
  let sentBody: unknown = null;
  server.use(
    http.put(`${API_URL}/courses/course-1/documents`, async ({ request }) => {
      sentBody = await request.json();
      return HttpResponse.json(algebra);
    }),
  );
  const dialog = await openPicker();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));
  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Week 1/ }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

  await vi.waitFor(() => expect(sentBody).toEqual({ document_ids: ["lecture"], confirm_emptied: false }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

test("Save is disabled until something changes", async () => {
  const dialog = await openPicker();
  const save = within(dialog).getByRole("button", { name: "Save" });
  expect(save).toBeDisabled();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));
  expect(save).toBeEnabled();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));
  expect(save).toBeDisabled();
});

test("Cancel sends nothing", async () => {
  let wasCalled = false;
  server.use(
    http.put(`${API_URL}/courses/course-1/documents`, () => {
      wasCalled = true;
      return HttpResponse.json(algebra);
    }),
  );
  const dialog = await openPicker();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(wasCalled).toBe(false);
});

test("shows the selected count", async () => {
  const dialog = await openPicker();
  expect(within(dialog).getByText("1 selected")).toBeInTheDocument();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));

  expect(within(dialog).getByText("2 selected")).toBeInTheDocument();
});

test("filters rows by search", async () => {
  const dialog = await openPicker();
  const search = within(dialog).getByRole("searchbox", { name: "Search documents" });

  await userEvent.type(search, "pag");
  expect(within(dialog).getAllByRole("checkbox")).toHaveLength(1);
  expect(within(dialog).getByRole("checkbox", { name: /Paging notes/ })).toBeInTheDocument();

  await userEvent.click(within(dialog).getByRole("button", { name: "Clear search" }));
  expect(search).toHaveValue("");
  expect(within(dialog).getAllByRole("checkbox")).toHaveLength(3);
});

test("asks for uploads when the library is empty", async () => {
  serveLibrary([draft]);
  renderWithQueryClient(<AddDocumentsButton course={algebra} />);
  await userEvent.click(await screen.findByRole("button", { name: "Add from library" }));
  const dialog = screen.getByRole("dialog", { name: "Linear Algebra documents" });

  await vi.waitFor(() => expect(dialog).toHaveTextContent("Upload documents in the Library first."));
  expect(within(dialog).getByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
  expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
});

test("shows an error and keeps the dialog open when saving fails", async () => {
  server.use(
    http.put(`${API_URL}/courses/course-1/documents`, () =>
      HttpResponse.json({ detail: "Document not found." }, { status: 404 }),
    ),
  );
  const dialog = await openPicker();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

  expect(await within(dialog).findByText("Document not found.")).toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "Linear Algebra documents" })).toBeInTheDocument();
});

test("ignores course documents that are no longer in the library", async () => {
  const withDeleted = makeCourse({
    documents: [
      { id: "week", display_name: "Week 1", file_type: "pdf" },
      { id: "gone", display_name: "Deleted elsewhere", file_type: "pdf" },
    ],
  });
  let sentBody: unknown = null;
  server.use(
    http.get(`${API_URL}/courses`, () => HttpResponse.json([withDeleted])),
    http.put(`${API_URL}/courses/course-1/documents`, async ({ request }) => {
      sentBody = await request.json();
      return HttpResponse.json(withDeleted);
    }),
  );
  const dialog = await openPicker();
  expect(within(dialog).getByText("1 selected")).toBeInTheDocument();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

  await vi.waitFor(() => expect(sentBody).toEqual({ document_ids: ["week", "lecture"], confirm_emptied: false }));
});

test("a failed save refreshes the library so the retry can succeed", async () => {
  let libraryDocuments = [week, paging, lecture];
  let saveCount = 0;
  let sentBody: unknown = null;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json(libraryDocuments)),
    http.put(`${API_URL}/courses/course-1/documents`, async ({ request }) => {
      saveCount += 1;
      sentBody = await request.json();
      if (saveCount === 1) {
        libraryDocuments = [week, lecture];
        return HttpResponse.json({ detail: "Document not found." }, { status: 404 });
      }
      return HttpResponse.json(algebra);
    }),
  );
  const dialog = await openPicker();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Paging notes/ }));
  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Lecture 2/ }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  await within(dialog).findByText("Document not found.");
  await vi.waitFor(() => expect(within(dialog).queryByText("Paging notes")).not.toBeInTheDocument());

  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

  await vi.waitFor(() => expect(saveCount).toBe(2));
  expect(sentBody).toEqual({ document_ids: ["week", "lecture"], confirm_emptied: false });
});

test("offers a retry when the library fails to load", async () => {
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json({}, { status: 500 })));
  renderWithQueryClient(<AddDocumentsButton course={algebra} />);
  await userEvent.click(await screen.findByRole("button", { name: "Add from library" }));
  const dialog = screen.getByRole("dialog", { name: "Linear Algebra documents" });

  expect(await within(dialog).findByText("Couldn’t load your documents.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

test("keeps a document that joined the course while the picker was open", async () => {
  let sentBody: unknown = null;
  server.use(
    http.put(`${API_URL}/courses/course-1/documents`, async ({ request }) => {
      sentBody = await request.json();
      return HttpResponse.json(algebra);
    }),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const showPicker = (course: Course) => (
    <QueryClientProvider client={queryClient}>
      <CourseDocumentsPicker course={course} onClose={() => {}} />
    </QueryClientProvider>
  );
  const { rerender } = render(showPicker(algebra));
  await userEvent.click(await screen.findByRole("checkbox", { name: /Paging notes/ }));

  const uploaded = { id: "lecture", display_name: "Lecture 2", file_type: "slides" as const };
  rerender(showPicker({ ...algebra, documents: [...algebra.documents, uploaded] }));
  expect(screen.getByRole("checkbox", { name: /Lecture 2/ })).toBeChecked();
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(sentBody).toEqual({ document_ids: ["week", "lecture", "paging"], confirm_emptied: true }));
});

test("can't be saved with nothing selected", async () => {
  const dialog = await openPicker();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Week 1/ }));

  expect(within(dialog).getByText("0 selected")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
});

test("warns before taking another course's last document", async () => {
  const dialog = await openPicker();
  expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();

  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Paging notes/ }));

  expect(within(dialog).getByRole("status")).toHaveTextContent(
    "“Operating Systems” has no other documents, so the course is deleted too.",
  );
});
