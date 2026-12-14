import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Course } from "@/types/api";

import { CourseShelf } from "../components/course-shelf";

function serveCourses(courses: Course[]) {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json(courses)));
}

const current = { id: "doc-1", display_name: "Notes 7", file_type: "pdf" } as const;
const other = { id: "doc-2", display_name: "Notes 8", file_type: "pdf" } as const;
const unrelated = { id: "doc-3", display_name: "Essay", file_type: "text" } as const;

test("lists only the courses that hold the document, by name", async () => {
  serveCourses([
    makeCourse({ id: "c1", name: "MAT2141", documents: [current, other] }),
    makeCourse({ id: "c2", name: "English", documents: [unrelated] }),
    makeCourse({ id: "c3", name: "Exam prep", documents: [current] }),
  ]);
  renderWithQueryClient(<CourseShelf documentId="doc-1" />);

  const headings = await screen.findAllByRole("heading");

  expect(headings.map((heading) => heading.textContent)).toEqual(["Exam prep", "MAT2141"]);
  expect(screen.queryByText("English")).not.toBeInTheDocument();
  expect(screen.queryByText("Essay")).not.toBeInTheDocument();
});

test("links the other documents and marks the open one without a link", async () => {
  serveCourses([makeCourse({ id: "c1", name: "MAT2141", documents: [current, other] })]);
  renderWithQueryClient(<CourseShelf documentId="doc-1" />);

  const course = within(await screen.findByRole("region", { name: "MAT2141" }));

  expect(course.getByRole("link", { name: "Notes 8" })).toHaveAttribute("href", "/documents/doc-2");
  expect(course.queryByRole("link", { name: "Notes 7" })).not.toBeInTheDocument();
  expect(course.getByText("Notes 7").parentElement).toHaveAttribute("aria-current", "page");
});

test("does not make course names clickable", async () => {
  serveCourses([makeCourse({ id: "c1", name: "MAT2141", documents: [current] })]);
  renderWithQueryClient(<CourseShelf documentId="doc-1" />);

  await screen.findByText("MAT2141");

  expect(screen.queryByRole("link", { name: /MAT2141/ })).not.toBeInTheDocument();
});

test("points to the courses page when the document is in no course", async () => {
  serveCourses([makeCourse({ documents: [unrelated] })]);
  renderWithQueryClient(<CourseShelf documentId="doc-1" />);

  expect(await screen.findByText("Not in any course yet.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to courses" })).toHaveAttribute("href", "/courses");
});
