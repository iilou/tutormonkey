import { makeCourse, makeDocument } from "@/testing/mocks/handlers";

import { buildShelfRows } from "../shelf-rows";

test("groups documents by course, with numbers in order and Unsorted last", () => {
  const courses = [
    makeCourse({ id: "unsorted", name: "Unsorted", is_unsorted: true }),
    makeCourse({ id: "z", name: "Zoology" }),
    makeCourse({ id: "c10", name: "MAT 10" }),
    makeCourse({ id: "c9", name: "mat 9" }),
  ];
  const documents = courses.map((course) => makeDocument({ id: `in-${course.id}`, course_id: course.id }));

  const rows = buildShelfRows(documents, courses);

  expect(rows.map((row) => row.name)).toEqual(["mat 9", "MAT 10", "Zoology", "Unsorted"]);
  expect(rows.map((row) => row.documents.map((document) => document.id))).toEqual([
    ["in-c9"],
    ["in-c10"],
    ["in-z"],
    ["in-unsorted"],
  ]);
});

test("keeps documents whose course has not loaded", () => {
  const document = makeDocument();

  expect(buildShelfRows([document], [])).toEqual([
    { id: "unknown", name: "Documents", courseId: null, documents: [document] },
  ]);
});

test("leaves out courses without a matching document", () => {
  expect(buildShelfRows([], [makeCourse()])).toEqual([]);
});

test("keeps the incoming order inside a row", () => {
  const rows = buildShelfRows([makeDocument({ id: "b" }), makeDocument({ id: "a" })], [makeCourse()]);

  expect(rows[0].documents.map((document) => document.id)).toEqual(["b", "a"]);
});
