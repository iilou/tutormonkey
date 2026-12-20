import { makeCourse, makeDocument } from "@/testing/mocks/handlers";

import { countLoose, scopeToCourse } from "../course-scope";
import { LOOSE_ROW_ID } from "../shelf-rows";

const biology = makeDocument({ id: "doc-1", display_name: "Biology notes.pdf" });
const essay = makeDocument({ id: "doc-2", display_name: "History essay" });
const loose = makeDocument({ id: "doc-3", display_name: "Loose page" });
const documents = [biology, essay, loose];
const biologyCourse = makeCourse({ id: "bio", name: "Biology", documents: [{ id: "doc-1", display_name: "Biology notes.pdf", file_type: "pdf" }] });
const historyCourse = makeCourse({ id: "his", name: "History", documents: [{ id: "doc-2", display_name: "History essay", file_type: "pdf" }] });
const courses = [biologyCourse, historyCourse];

test("no course filter keeps everything", () => {
  expect(scopeToCourse(documents, courses, null)).toEqual({ documents, courses });
});

test("a course filter keeps that course and its documents", () => {
  const scope = scopeToCourse(documents, courses, "his");

  expect(scope.documents).toEqual([essay]);
  expect(scope.courses).toEqual([historyCourse]);
});

test("the loose filter keeps documents in no course and drops every course", () => {
  const scope = scopeToCourse(documents, courses, LOOSE_ROW_ID);

  expect(scope.documents).toEqual([loose]);
  expect(scope.courses).toEqual([]);
});

test("counts documents in no course", () => {
  expect(countLoose(documents, courses)).toBe(1);
});
