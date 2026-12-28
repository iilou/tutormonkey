import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Course } from "@/types/api";

import { CourseList } from "../components/course-list";
import { NewCourseButton } from "../components/new-course-button";

let storedCourses: Course[] = [];

function serveCourses(courses: Course[]) {
  storedCourses = courses;
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json(storedCourses)));
}

function renderPage() {
  renderWithQueryClient(
    <>
      <NewCourseButton />
      <CourseList />
    </>,
  );
}

async function pickDocument() {
  await userEvent.click(await screen.findByRole("checkbox", { name: /Biology notes/ }));
}

const twoDocuments = [
  { id: "doc-1", display_name: "Week 1", file_type: "pdf" as const },
  { id: "doc-2", display_name: "Week 2", file_type: "pdf" as const },
];

test("creates a course from the header button", async () => {
  serveCourses([]);
  let sentBody: unknown = null;
  server.use(
    http.post(`${API_URL}/courses`, async ({ request }) => {
      sentBody = await request.json();
      storedCourses = [makeCourse({ id: "course-2", name: "Operating Systems" })];
      return HttpResponse.json(storedCourses[0], { status: 201 });
    }),
  );
  renderPage();
  await screen.findByText("Make your first course");

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  const dialog = screen.getByRole("dialog", { name: "New course" });
  expect(within(dialog).getByRole("button", { name: "Create" })).toBeDisabled();
  await userEvent.type(within(dialog).getByPlaceholderText("Course name"), "Operating Systems");
  await pickDocument();
  expect(within(dialog).getByText("1 selected")).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

  expect(await screen.findByText("Operating Systems")).toBeInTheDocument();
  expect(sentBody).toEqual({ name: "Operating Systems", document_ids: ["doc-1"], confirm_emptied: false });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("shows the server's duplicate-name message", async () => {
  serveCourses([]);
  server.use(
    http.post(`${API_URL}/courses`, () =>
      HttpResponse.json({ detail: "You already have a course called Operating Systems." }, { status: 409 }),
    ),
  );
  renderPage();

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  await userEvent.type(screen.getByPlaceholderText("Course name"), "Operating Systems");
  await pickDocument();
  await userEvent.click(screen.getByRole("button", { name: "Create" }));

  expect(await screen.findByText("You already have a course called Operating Systems.")).toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "New course" })).toBeInTheDocument();
});

test("refuses a blank name without calling the API", async () => {
  serveCourses([]);
  let wasCalled = false;
  server.use(
    http.post(`${API_URL}/courses`, () => {
      wasCalled = true;
      return HttpResponse.json(makeCourse(), { status: 201 });
    }),
  );
  renderPage();

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  await userEvent.type(screen.getByPlaceholderText("Course name"), "   ");
  await pickDocument();
  await userEvent.click(screen.getByRole("button", { name: "Create" }));

  expect(await screen.findByText("Enter a name.")).toBeInTheDocument();
  expect(wasCalled).toBe(false);
});

test("disables Create while the course is being created", async () => {
  serveCourses([]);
  server.use(http.post(`${API_URL}/courses`, () => new Promise<Response>(() => {})));
  renderPage();

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  await userEvent.type(screen.getByPlaceholderText("Course name"), "Operating Systems");
  await pickDocument();
  await userEvent.click(screen.getByRole("button", { name: "Create" }));

  expect(await screen.findByRole("button", { name: "Create" })).toBeDisabled();
});

test("a course card only offers to delete the course", async () => {
  serveCourses([makeCourse()]);
  renderPage();

  const card = await screen.findByRole("listitem");

  expect(within(card).getAllByRole("button")).toHaveLength(1);
  expect(within(card).getByRole("button", { name: "Delete Linear Algebra" })).toBeInTheDocument();
});

test("shows an error when deletion fails", async () => {
  serveCourses([makeCourse()]);
  server.use(http.delete(`${API_URL}/courses/course-1`, () => HttpResponse.json({}, { status: 500 })));
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Delete Linear Algebra" }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
});

test("a new course needs a document, so an empty library points to uploading", async () => {
  serveCourses([]);
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([])));
  renderPage();

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  await userEvent.type(screen.getByPlaceholderText("Course name"), "Operating Systems");

  expect(await screen.findByRole("link", { name: "Library" })).toHaveAttribute("href", "/library");
  expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
});

test("warns when a new course takes another course's last document", async () => {
  serveCourses([makeCourse({ documents: twoDocuments.slice(0, 1) })]);
  let sentBody: unknown = null;
  server.use(
    http.post(`${API_URL}/courses`, async ({ request }) => {
      sentBody = await request.json();
      return HttpResponse.json(makeCourse({ id: "course-2" }), { status: 201 });
    }),
  );
  renderPage();
  await screen.findByText("Linear Algebra");

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  await userEvent.type(screen.getByPlaceholderText("Course name"), "Systems");
  await pickDocument();
  expect(screen.getByText(/“Linear Algebra” has no other documents/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Create" }));

  await vi.waitFor(() =>
    expect(sentBody).toEqual({ name: "Systems", document_ids: ["doc-1"], confirm_emptied: true }),
  );
});

test.each([
  { choice: "Move its 2 documents to Unsorted", withDocuments: "false" },
  { choice: "Delete its 2 documents too", withDocuments: "true" },
])("deleting a course can: $choice", async ({ choice, withDocuments }) => {
  serveCourses([makeCourse({ documents: twoDocuments })]);
  let sentChoice: string | null = null;
  server.use(
    http.get(`${API_URL}/documents`, () => HttpResponse.json(twoDocuments.map((document) => makeDocument(document)))),
    http.delete(`${API_URL}/courses/course-1`, ({ request }) => {
      sentChoice = new URL(request.url).searchParams.get("with_documents");
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Delete Linear Algebra" }));
  const dialog = screen.getByRole("dialog", { name: "Delete course?" });
  expect(within(dialog).getByRole("radio", { name: /Move its/ })).toBeChecked();
  await userEvent.click(within(dialog).getByRole("radio", { name: choice }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

  await vi.waitFor(() => expect(sentChoice).toBe(withDocuments));
});
