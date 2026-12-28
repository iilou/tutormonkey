import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse, makeDocument } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";
import type { Course, CourseDocument } from "@/types/api";

import { FANNED_COUNT } from "../components/course-card";
import { CourseList } from "../components/course-list";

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
  const names = screen.getAllByRole("link").map((link) => link.textContent);

  expect(names).toEqual(["Algebra", "CS 61B", "CS 161"]);
});

test("lists Unsorted last, without a way to delete it", async () => {
  serveCourses([
    makeCourse({ id: "c1", name: "Unsorted", is_unsorted: true }),
    makeCourse({ id: "c2", name: "Zoology" }),
  ]);
  renderWithQueryClient(<CourseList />);

  await screen.findByText("Zoology");

  expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["Zoology", "Unsorted"]);
  expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Delete Zoology"]);
});

test("shows the count and fans only the first documents by natural name", async () => {
  const numbers = Array.from({ length: FANNED_COUNT + 1 }, (_, index) => index + 8);
  const names = numbers.map((number) => `Lecture ${number}`).reverse();
  serveCourses([makeCourse({ documents: makeDocuments(names) })]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText(`${names.length} documents`)).toBeInTheDocument();
  const shownNames = screen.getAllByTestId("course-cover").map((cover) => cover.querySelector("[title]")?.getAttribute("title"));
  expect(shownNames).toEqual(names.slice().reverse().slice(0, FANNED_COUNT));
});

test("shows a document's first page as its cover", async () => {
  const coverUrl = "https://files.test/covers/doc-0.webp";
  serveCourses([makeCourse({ documents: makeDocuments(["Lecture 1"]) })]);
  server.use(http.get(`${API_URL}/documents`, () => HttpResponse.json([makeDocument({ id: "doc-0", cover_url: coverUrl })])));
  renderWithQueryClient(<CourseList />);

  const cover = await screen.findByTestId("course-cover");

  await waitFor(() => expect(cover.querySelector("img")).toHaveAttribute("src", coverUrl));
});

test("links a course with documents to its course page", async () => {
  serveCourses([makeCourse({ documents: makeDocuments(["Lecture 1"]) })]);
  renderWithQueryClient(<CourseList />);

  const link = await screen.findByRole("link", { name: "Linear Algebra" });
  expect(link).toHaveAttribute("href", "/courses/course-1");
});

test("an empty course links to its page so documents can be added there", async () => {
  serveCourses([makeCourse()]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("No documents yet")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Linear Algebra" })).toHaveAttribute("href", "/courses/course-1");
});

test("shows the full name on hover for long names", async () => {
  const longName = "x".repeat(100);
  serveCourses([makeCourse({ name: longName, documents: makeDocuments(["Lecture 1"]) })]);
  renderWithQueryClient(<CourseList />);

  const link = await screen.findByRole("link", { name: longName });
  expect(link).toHaveAttribute("title", longName);
});

test("shows the course count", async () => {
  serveCourses([makeCourse({ id: "c1", name: "A" }), makeCourse({ id: "c2", name: "B" })]);
  renderWithQueryClient(<CourseList />);

  expect(await screen.findByText("2 courses")).toBeInTheDocument();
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
