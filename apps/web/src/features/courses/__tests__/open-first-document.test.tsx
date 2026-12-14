import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";

import { API_URL, makeCourse } from "@/testing/mocks/handlers";
import { server } from "@/testing/mocks/server";
import { renderWithQueryClient } from "@/testing/test-utils";

import { OpenFirstDocument } from "../components/open-first-document";

const replace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
}));

beforeEach(() => {
  replace.mockClear();
});

test("opens the first document by natural name order", async () => {
  const documents = [
    { id: "d10", display_name: "Lecture 10", file_type: "pdf" as const },
    { id: "d2", display_name: "Lecture 2", file_type: "pdf" as const },
  ];
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse({ documents })])));

  renderWithQueryClient(<OpenFirstDocument courseId="course-1" />);

  await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/documents/d2"));
  expect(replace).toHaveBeenCalledTimes(1);
});

test("says when the course is empty", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse()])));

  renderWithQueryClient(<OpenFirstDocument courseId="course-1" />);

  expect(await screen.findByText("This course has no documents yet.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to courses" })).toHaveAttribute("href", "/courses");
  expect(replace).not.toHaveBeenCalled();
});

test("says when the course does not exist", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json([makeCourse()])));

  renderWithQueryClient(<OpenFirstDocument courseId="not-a-uuid" />);

  expect(await screen.findByText("Course not found.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to courses" })).toHaveAttribute("href", "/courses");
  expect(replace).not.toHaveBeenCalled();
});

test("shows a status while loading", () => {
  server.use(http.get(`${API_URL}/courses`, () => new Promise<Response>(() => {})));

  renderWithQueryClient(<OpenFirstDocument courseId="course-1" />);

  expect(screen.getByText("Opening course…")).toBeInTheDocument();
});

test("offers a retry when courses fail to load", async () => {
  server.use(http.get(`${API_URL}/courses`, () => HttpResponse.json({}, { status: 500 })));

  renderWithQueryClient(<OpenFirstDocument courseId="course-1" />);

  expect(await screen.findByText("Couldn’t load your courses.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});
