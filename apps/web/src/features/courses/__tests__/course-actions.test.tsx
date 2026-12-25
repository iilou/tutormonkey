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

test("a course card only offers to delete the course", async () => {
  serveCourses([makeCourse()]);
  renderPage();

  const card = await screen.findByRole("listitem");

  expect(within(card).getAllByRole("button")).toHaveLength(1);
  expect(within(card).getByRole("button", { name: "Delete Linear Algebra" })).toBeInTheDocument();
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

test("shows an error when deletion fails", async () => {
  serveCourses([makeCourse()]);
  server.use(http.delete(`${API_URL}/courses/course-1`, () => HttpResponse.json({}, { status: 500 })));
  renderPage();

  await userEvent.click(await screen.findByRole("button", { name: "Delete Linear Algebra" }));
  await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Try again.");
});

test("creates a course with the chosen documents", async () => {
  serveCourses([]);
  let sentBody: unknown = null;
  server.use(
    http.post(`${API_URL}/courses`, () => HttpResponse.json(makeCourse(), { status: 201 })),
    http.put(`${API_URL}/courses/course-1/documents`, async ({ request }) => {
      sentBody = await request.json();
      return HttpResponse.json(makeCourse());
    }),
  );
  renderPage();

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  const dialog = screen.getByRole("dialog", { name: "New course" });
  await userEvent.type(within(dialog).getByRole("textbox", { name: "Name" }), "Linear Algebra");
  await userEvent.click(await within(dialog).findByRole("checkbox", { name: /Biology notes/ }));
  expect(within(dialog).getByText("1 selected")).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));

  await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(sentBody).toEqual({ document_ids: ["doc-1"] });
});

test("retries only the documents when the course was already created", async () => {
  serveCourses([]);
  let createCount = 0;
  let saveCount = 0;
  server.use(
    http.post(`${API_URL}/courses`, () => {
      createCount += 1;
      return HttpResponse.json(makeCourse(), { status: 201 });
    }),
    http.put(`${API_URL}/courses/course-1/documents`, () => {
      saveCount += 1;
      if (saveCount === 1) {
        return HttpResponse.json({ detail: "Down" }, { status: 503 });
      }
      return HttpResponse.json(makeCourse());
    }),
  );
  renderPage();

  await userEvent.click(screen.getByRole("button", { name: "New course" }));
  const dialog = screen.getByRole("dialog", { name: "New course" });
  await userEvent.type(within(dialog).getByRole("textbox", { name: "Name" }), "Linear Algebra");
  await userEvent.click(await within(dialog).findByRole("checkbox", { name: /Biology notes/ }));
  await userEvent.click(within(dialog).getByRole("button", { name: "Create" }));
  expect(await within(dialog).findByText(/its documents weren’t added/)).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole("button", { name: "Add documents" }));

  await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(createCount).toBe(1);
  expect(saveCount).toBe(2);
});
