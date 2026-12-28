import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Course, DocumentMetadata } from "@/types/api";

import { CourseView } from "../course-view";

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));

let course: Course;
let documents: DocumentMetadata[];

function setCourseDocuments(ids: string[]) {
  const members = ids.flatMap((id) => documents.find((document) => document.id === id) ?? []);
  course = { ...course, documents: members.map(({ id, display_name, file_type }) => ({ id, display_name, file_type })) };
}

beforeEach(() => {
  documents = [
    makeDocument({ id: "week-2", display_name: "Week 2" }),
    makeDocument({ id: "week-1", display_name: "Week 1" }),
    makeDocument({ id: "essay", display_name: "Essay", file_type: "slides" }),
    makeDocument({ id: "loose", display_name: "Loose", course_id: "course-2" }),
  ];
  course = makeCourse();
  router.push.mockClear();
  setCourseDocuments(["week-2", "week-1", "essay"]);
  server.use(
    http.get(`${API_URL}/courses`, () => HttpResponse.json([course])),
    http.get(`${API_URL}/documents`, () => HttpResponse.json(documents)),
  );
});

async function renderCourse() {
  renderWithQueryClient(<CourseView courseId="course-1" />);
  await screen.findByRole("heading", { name: "Documents" });
}

function shownNames() {
  return screen.getAllByRole("textbox", { name: /^Name of/ }).map((field) => (field as HTMLTextAreaElement).value);
}

test("lists the documents in the saved order, not by name", async () => {
  await renderCourse();

  expect(shownNames()).toEqual(["Week 2", "Week 1", "Essay"]);
  expect(screen.getByRole("heading", { level: 1, name: "Linear Algebra" })).toBeInTheDocument();
});

test("saves a new course name and description", async () => {
  const sent: unknown[] = [];
  server.use(
    http.patch(`${API_URL}/courses/course-1`, async ({ request }) => {
      const body = (await request.json()) as Partial<Course>;
      sent.push(body);
      course = { ...course, ...body };
      return HttpResponse.json(course);
    }),
  );
  await renderCourse();

  await userEvent.type(screen.getByRole("textbox", { name: "Course name" }), " II{Enter}");
  await userEvent.type(screen.getByRole("textbox", { name: "Course description" }), "Spring term{Enter}");

  await screen.findByRole("heading", { level: 1, name: "Linear Algebra II" });
  await waitFor(() => expect(sent).toEqual([{ name: "Linear Algebra II" }, { description: "Spring term" }]));
  expect(screen.getByRole("textbox", { name: "Course description" })).toHaveValue("Spring term");
});

test("renames a document by typing over its name", async () => {
  server.use(
    http.patch(`${API_URL}/documents/week-1`, async ({ request }) => {
      const body = (await request.json()) as { display_name: string };
      documents = documents.map((document) => (document.id === "week-1" ? { ...document, ...body } : document));
      return HttpResponse.json(documents[1]);
    }),
  );
  await renderCourse();

  const field = screen.getByRole("textbox", { name: "Name of Week 1" });
  await userEvent.clear(field);
  await userEvent.type(field, "Vectors{Enter}");

  expect(await screen.findByRole("textbox", { name: "Name of Vectors" })).toHaveValue("Vectors");
});

test("opening a row shows its contents and actions, and only one row is open", async () => {
  server.use(
    http.get(`${API_URL}/documents/week-1/sections`, () =>
      HttpResponse.json([{ id: "s1", title: "Subspaces", level: 1, start_page: 9, end_page: 12, children: [] }]),
    ),
  );
  await renderCourse();

  await userEvent.click(screen.getByRole("button", { name: "Expand Week 1" }));

  expect(await screen.findByRole("link", { name: /Subspaces/ })).toHaveAttribute("href", "/documents/week-1?sourcePage=9");
  expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("href", "/documents/week-1");

  await userEvent.click(screen.getByRole("button", { name: "Expand Essay" }));
  expect(screen.getByText("This document has no headings to list.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Expand Week 1" })).toHaveAttribute("aria-expanded", "false");
  expect(screen.getAllByRole("link", { name: "Open" })).toHaveLength(1);
});

test("removes a document and puts it back where it was", async () => {
  let restoredIds: string[] = [];
  server.use(
    http.delete(`${API_URL}/courses/course-1/documents/week-1`, () => {
      setCourseDocuments(["week-2", "essay"]);
      return new HttpResponse(null, { status: 204 });
    }),
    http.put(`${API_URL}/courses/course-1/documents`, async ({ request }) => {
      restoredIds = ((await request.json()) as { document_ids: string[] }).document_ids;
      setCourseDocuments(restoredIds);
      return HttpResponse.json(course);
    }),
  );
  await renderCourse();

  await userEvent.click(screen.getByRole("button", { name: "Expand Week 1" }));
  await userEvent.click(screen.getByRole("button", { name: "Remove from course" }));
  await screen.findByText(/Moved from this course/);
  expect(shownNames()).toEqual(["Week 2", "Essay"]);

  await userEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() => expect(shownNames()).toEqual(["Week 2", "Week 1", "Essay"]));
  expect(restoredIds).toEqual(["week-2", "week-1", "essay"]);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument());
});

test("removing the last document asks first, then leaves the deleted course", async () => {
  documents = documents.filter((document) => document.id === "week-1");
  setCourseDocuments(["week-1"]);
  const confirmations: (string | null)[] = [];
  server.use(
    http.delete(`${API_URL}/courses/course-1/documents/week-1`, ({ request }) => {
      confirmations.push(new URL(request.url).searchParams.get("confirm_emptied"));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  await renderCourse();
  await userEvent.click(screen.getByRole("button", { name: "Expand Week 1" }));

  await userEvent.click(screen.getByRole("button", { name: "Remove from course" }));
  const dialog = screen.getByRole("dialog", { name: "Remove the last document?" });
  expect(dialog).toHaveTextContent("“Linear Algebra” has no other documents, so the course is deleted too.");
  await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(confirmations).toEqual([]);

  await userEvent.click(screen.getByRole("button", { name: "Remove from course" }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));

  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/courses"));
  expect(confirmations).toEqual(["true"]);
  expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
});

test("Unsorted can only be read and reordered", async () => {
  course = { ...course, name: "Unsorted", is_unsorted: true };
  await renderCourse();
  await userEvent.click(screen.getByRole("button", { name: "Expand Week 1" }));

  expect(screen.getByRole("heading", { level: 1, name: "Unsorted" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reorder Week 1" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open" })).toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Course name" })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox", { name: "Course description" })).not.toBeInTheDocument();
  for (const name of ["Add from library", "Upload", "Remove from course"]) {
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  }
  expect(screen.queryByRole("link", { name: "Chat with this course" })).not.toBeInTheDocument();
});

test("shows indexing and failed documents, and reindexes only the failed ones", async () => {
  documents = documents.map((document) => {
    if (document.id === "week-1") {
      return { ...document, index_status: "failed", index_error: "The file is encrypted." };
    }
    if (document.id === "week-2") {
      return { ...document, index_status: "processing" };
    }
    return document;
  });
  const reindexed: string[] = [];
  server.use(
    http.post(`${API_URL}/documents/:documentId/index/retry`, ({ params }) => {
      reindexed.push(String(params.documentId));
      documents = documents.map((document) =>
        document.id === params.documentId ? { ...document, index_status: "queued", index_error: null } : document,
      );
      return HttpResponse.json(documents.find((document) => document.id === params.documentId));
    }),
  );
  await renderCourse();

  await userEvent.click(screen.getByRole("button", { name: "Expand Week 1" }));
  expect(screen.getByText("The file is encrypted.")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Expand Week 2" }));
  expect(screen.getByText("Contents will appear here once indexing finishes.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reindex" })).toBeDisabled();

  await userEvent.click(screen.getByRole("button", { name: "Reindex 1 failed" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: /failed$/ })).not.toBeInTheDocument());
  expect(reindexed).toEqual(["week-1"]);
});

test("links to the reader and to chat scoped to this course", async () => {
  await renderCourse();

  expect(screen.getByRole("link", { name: "Open in reader" })).toHaveAttribute("href", "/documents/week-2");
  expect(screen.getByRole("link", { name: "Chat with this course" })).toHaveAttribute(
    "href",
    "/documents/week-2?chat=open",
  );
  expect(screen.getByRole("link", { name: "Back to courses" })).toHaveAttribute("href", "/courses");
});

test("adds documents from the library after the existing ones", async () => {
  let sentIds: string[] = [];
  server.use(
    http.put(`${API_URL}/courses/course-1/documents`, async ({ request }) => {
      sentIds = ((await request.json()) as { document_ids: string[] }).document_ids;
      setCourseDocuments(sentIds);
      return HttpResponse.json(course);
    }),
  );
  await renderCourse();

  await userEvent.click(screen.getByRole("button", { name: "Add from library" }));
  const dialog = screen.getByRole("dialog");
  await userEvent.click(within(dialog).getByRole("checkbox", { name: /Loose/ }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

  await waitFor(() => expect(shownNames()).toEqual(["Week 2", "Week 1", "Essay", "Loose"]));
  expect(sentIds).toEqual(["week-2", "week-1", "essay", "loose"]);
});

test("flashcards and quizzes are placeholders", async () => {
  await renderCourse();

  await userEvent.click(screen.getByRole("tab", { name: /Flashcards/ }));
  expect(screen.getByRole("heading", { name: "Flashcards are coming" })).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: /Quizzes/ }));
  expect(screen.getByRole("heading", { name: "Quizzes are coming" })).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: /Documents/ }));
  expect(screen.getByRole("heading", { name: "Documents" })).toBeVisible();
});

test("an empty course offers ways to add documents and no reader links", async () => {
  setCourseDocuments([]);
  await renderCourse();

  expect(screen.getByText("Add documents from your library, or upload new ones.")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Open in reader" })).not.toBeInTheDocument();
});

test("says when the course does not exist", async () => {
  renderWithQueryClient(<CourseView courseId="not-a-uuid" />);

  expect(await screen.findByRole("heading", { name: "Course not found" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to courses" })).toHaveAttribute("href", "/courses");
});

test("offers a retry when the course fails to load", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json({}, { status: 500 })));
  renderWithQueryClient(<CourseView courseId="course-1" />);

  expect(await screen.findByText("Couldn’t load this course.")).toBeInTheDocument();
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([course])));
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByRole("heading", { name: "Documents" })).toBeInTheDocument();
});
