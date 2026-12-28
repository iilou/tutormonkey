import { makeCourse, makeDocument } from "@/testing/mocks/handlers";

import { scopeToCourse } from "../course-scope";

const biology = makeDocument({ id: "doc-1", course_id: "bio" });
const essay = makeDocument({ id: "doc-2", course_id: "his" });
const documents = [biology, essay];
const courses = [makeCourse({ id: "bio", name: "Biology" }), makeCourse({ id: "his", name: "History" })];

test("no course filter keeps everything", () => {
  expect(scopeToCourse(documents, courses, null)).toEqual({ documents, courses });
});

test("a course filter keeps that course and its documents", () => {
  expect(scopeToCourse(documents, courses, "his")).toEqual({ documents: [essay], courses: [courses[1]] });
});

test("a filter for a course that is gone keeps everything", () => {
  expect(scopeToCourse(documents, courses, "deleted")).toEqual({ documents, courses });
});
