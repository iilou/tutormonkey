import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse } from "@/testing/mocks/handlers";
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
  await userEvent.type(within(dialog).getByPlaceholderText("Course name"), "Operating Systems");
  await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

  expect(await screen.findByText("Operating Systems")).toBeInTheDocument();
  expect(sentBody).toEqual({ name: "Operating Systems" });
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
  await userEvent.click(screen.getByRole("button", { name: "Create" }));

  expect(await screen.findByRole("button", { name: "Create" })).toBeDisabled();
});

test("renames a course", async () => {
  serveCourses([makeCourse()]);
  let sentBody: unknown = null;
  server.use(
    http.patch(`${API_URL}/courses/course-1`, async ({ request }) => {
      sentBody = await request.json();
      return HttpResponse.json(makeCourse({ name: "Linear Algebra II" }));
    }),
  );
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Rename Linear Algebra" }));
  const dialog = screen.getByRole("dialog", { name: "Rename course" });
  const field = within(dialog).getByPlaceholderText("Course name");
  expect(field).toHaveValue("Linear Algebra");
  await userEvent.clear(field);
  await userEvent.type(field, "Linear Algebra II");
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

  await vi.waitFor(() => expect(sentBody).toEqual({ name: "Linear Algebra II" }));
});

test("delete confirmation says how many documents stay", async () => {
  serveCourses([makeCourse({ documents: twoDocuments })]);
  let wasDeleted = false;
  server.use(
    http.delete(`${API_URL}/courses/course-1`, () => {
      wasDeleted = true;
      return new HttpResponse(null, { status: 204 });
    }),
  );
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Delete Linear Algebra" }));
  const dialog = screen.getByRole("dialog", { name: "Delete course?" });
  expect(dialog).toHaveTextContent("“Linear Algebra” is removed. Its 2 documents stay in your library.");
  await userEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

  await vi.waitFor(() => expect(wasDeleted).toBe(true));
});

test("delete confirmation wording for one document", async () => {
  serveCourses([makeCourse({ documents: twoDocuments.slice(0, 1) })]);
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Delete Linear Algebra" }));

  expect(screen.getByRole("dialog", { name: "Delete course?" })).toHaveTextContent(
    "“Linear Algebra” is removed. Its 1 document stays in your library.",
  );
});

test("delete confirmation wording for an empty course", async () => {
  serveCourses([makeCourse()]);
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Delete Linear Algebra" }));

  const dialog = screen.getByRole("dialog", { name: "Delete course?" });
  expect(dialog).toHaveTextContent("“Linear Algebra” is removed.");
  expect(dialog).not.toHaveTextContent("stay");
});

test("shows an error when deletion fails", async () => {
  serveCourses([makeCourse()]);
  server.use(http.delete(`${API_URL}/courses/course-1`, () => HttpResponse.json({}, { status: 500 })));
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Delete Linear Algebra" }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

  expect(await screen.findByText("Deletion didn’t finish. Try again.")).toBeInTheDocument();
});
