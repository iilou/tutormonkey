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

function renderShelf() {
  renderWithQueryClient(<CourseShelf documentId="doc-1" />);
}

const current = { id: "doc-1", display_name: "Notes 7", file_type: "pdf" } as const;
const other = { id: "doc-2", display_name: "Notes 8", file_type: "pdf" } as const;
const unrelated = { id: "doc-3", display_name: "Essay", file_type: "slides" } as const;

test("shows only the course that holds the document", async () => {
  serveCourses([
    makeCourse({ id: "c1", name: "MAT2141", documents: [current, other] }),
    makeCourse({ id: "c2", name: "English", documents: [unrelated] }),
  ]);
  renderShelf();

  const headings = await screen.findAllByRole("heading");

  expect(headings.map((heading) => heading.textContent)).toEqual(["MAT2141"]);
  expect(screen.queryByText("English")).not.toBeInTheDocument();
  expect(screen.queryByText("Essay")).not.toBeInTheDocument();
});

test("links the other documents and marks the open one without a link", async () => {
  serveCourses([makeCourse({ id: "c1", name: "MAT2141", documents: [current, other] })]);
  renderShelf();

  const course = within(await screen.findByRole("region", { name: "MAT2141" }));

  expect(course.getByRole("link", { name: "Notes 8" })).toHaveAttribute("href", "/documents/doc-2");
  expect(course.queryByRole("link", { name: "Notes 7" })).not.toBeInTheDocument();
  expect(course.getByText("Notes 7", { ignore: "[aria-hidden] *" }).parentElement).toHaveAttribute("aria-current", "page");
});

test("does not make course names clickable", async () => {
  serveCourses([makeCourse({ id: "c1", name: "MAT2141", documents: [current] })]);
  renderShelf();

  await screen.findByText("MAT2141");

  expect(screen.queryByRole("link", { name: /MAT2141/ })).not.toBeInTheDocument();
});

test("offers a retry when the document's course is missing from the list", async () => {
  serveCourses([makeCourse({ documents: [unrelated] })]);
  renderShelf();

  expect(await screen.findByText("Couldn’t find this document’s course.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});

test("lists the documents in the course's reading order", async () => {
  serveCourses([makeCourse({ id: "c1", name: "MAT2141", documents: [other, current, unrelated] })]);
  renderShelf();

  const course = within(await screen.findByRole("region", { name: "MAT2141" }));

  const titles = course.getAllByRole("listitem").map((item) => item.firstElementChild?.getAttribute("title"));
  expect(titles).toEqual(["Notes 8", "Notes 7", "Essay"]);
});
