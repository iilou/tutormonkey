import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Course, CourseDocument } from "@/types/api";

import { CourseList } from "../components/course-list";
import { CoursesBadge } from "../components/courses-badge";

function serveCourses(courses: Course[]) {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json(courses)));
}

function makeDocuments(names: string[]): CourseDocument[] {
  return names.map((name, index) => ({ id: `doc-${index}`, display_name: name, file_type: "pdf" }));
}

test("lists courses by name with natural numbers", async () => {
  serveCourses([
    makeCourse({ id: "c1", name: "CS 161" }),
    makeCourse({ id: "c2", name: "CS 61B" }),
    makeCourse({ id: "c3", name: "Algebra" }),
  ]);
  renderWithQueryClient(<CourseList />);

  await screen.findByText("Algebra");
  const names = screen.getAllByRole("listitem").map((item) => item.querySelector("[data-course-name]")?.textContent);

  expect(names).toEqual(["Algebra", "CS 61B", "CS 161"]);
});

test("shows the count and the first four documents as covers", async () => {
  serveCourses([makeCourse({ documents: makeDocuments(["Lecture 10", "Week 1", "Lecture 2", "Problem set", "Reading"]) })]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("5 documents")).toBeInTheDocument();
  const shownNames = screen.getAllByTestId("course-document-name").map((item) => item.textContent);
  expect(shownNames).toEqual(["Lecture 2", "Lecture 10", "Problem set", "Reading"]);
  expect(screen.getByText("+ 1 more")).toBeInTheDocument();
  expect(screen.queryByText("Week 1")).not.toBeInTheDocument();
});

test("uses singular wording for one document", async () => {
  serveCourses([makeCourse({ documents: makeDocuments(["Lecture 1"]) })]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("1 document")).toBeInTheDocument();
});

test("shows no more line with three or fewer documents", async () => {
  serveCourses([makeCourse({ documents: makeDocuments(["A", "B", "C"]) })]);
  renderWithQueryClient(<CourseList />);

  await screen.findByText("3 documents");
  expect(screen.queryByText(/more/)).not.toBeInTheDocument();
});

test("links a course with documents to its course page", async () => {
  serveCourses([makeCourse({ documents: makeDocuments(["Lecture 1"]) })]);
  renderWithQueryClient(<CourseList />);

  const link = await screen.findByRole("link", { name: "Linear Algebra" });
  expect(link).toHaveAttribute("href", "/courses/course-1");
  expect(screen.getByTestId("open-icon")).toBeInTheDocument();
});

test("an empty course is not a link", async () => {
  serveCourses([makeCourse()]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("No documents yet")).toBeInTheDocument();
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.queryByTestId("open-icon")).not.toBeInTheDocument();
});

test("keeps long names on one line with the full name on hover", async () => {
  const longName = "x".repeat(100);
  serveCourses([makeCourse({ name: longName, documents: makeDocuments(["Lecture 1"]) })]);
  renderWithQueryClient(<CourseList />);

  const link = await screen.findByRole("link", { name: longName });
  expect(link).toHaveAttribute("title", longName);
  expect(link).toHaveClass("truncate");
});

test("shows the course count", async () => {
  serveCourses([makeCourse({ id: "c1", name: "A" }), makeCourse({ id: "c2", name: "B" })]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("2 courses")).toBeInTheDocument();
});

test("uses singular wording for one course", async () => {
  serveCourses([makeCourse()]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("1 course")).toBeInTheDocument();
});

test("shows an empty state", async () => {
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("Make your first course")).toBeInTheDocument();
});

test("offers a retry when courses fail to load", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json({ detail: "Broken" }, { status: 500 })));
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("Couldn’t load your courses.")).toBeInTheDocument();
  serveCourses([makeCourse()]);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByText("Linear Algebra")).toBeInTheDocument();
});

test("the badge counts courses and the distinct documents in them", async () => {
  const shared = { id: "doc-1", display_name: "Biology notes.pdf", file_type: "pdf" as const };
  const other = { id: "doc-2", display_name: "Essay.txt", file_type: "text" as const };
  server.use(
    http.get(`${API_URL}/courses`, () =>
      HttpResponse.json([
        makeCourse({ id: "a", name: "Algebra", documents: [shared] }),
        makeCourse({ id: "b", name: "Biology", documents: [shared, other] }),
      ]),
    ),
  );

  renderWithQueryClient(<CoursesBadge />);

  expect(await screen.findByText("2 courses · 2 documents")).toBeInTheDocument();
});
