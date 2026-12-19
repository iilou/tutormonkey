import { makeCourse, makeDocument } from "@/testing/mocks/handlers";

import { buildShelfRows } from "../shelf-rows";

function courseDocument(id: string) {
  return { id, display_name: id, file_type: "pdf" as const };
}

test("puts a document in every course that holds it", () => {
  const doc = makeDocument();
  const rows = buildShelfRows(
    [doc],
    [
      makeCourse({ id: "a", name: "Graphs", documents: [courseDocument("doc-1")] }),
      makeCourse({ id: "b", name: "Algorithms", documents: [courseDocument("doc-1")] }),
    ],
  );

  expect(rows.map((row) => row.name)).toEqual(["Algorithms", "Graphs"]);
  expect(rows.map((row) => row.courseId)).toEqual(["b", "a"]);
  expect(rows.every((row) => row.documents[0] === doc)).toBe(true);
});

test("collects documents in no course into a last row", () => {
  const rows = buildShelfRows([makeDocument()], [makeCourse()]);

  expect(rows).toEqual([{ id: "none", name: "Not in a course", courseId: null, documents: [makeDocument()] }]);
});

test("skips course documents missing from the documents list", () => {
  const course = makeCourse({ documents: [courseDocument("gone")] });

  expect(buildShelfRows([], [course])).toEqual([]);
});

test("keeps the incoming order inside a row", () => {
  const first = makeDocument({ id: "b" });
  const second = makeDocument({ id: "a" });
  const course = makeCourse({ documents: [courseDocument("a"), courseDocument("b")] });

  const rows = buildShelfRows([first, second], [course]);

  expect(rows[0].documents.map((document) => document.id)).toEqual(["b", "a"]);
});

test("orders course rows by name with numbers in order", () => {
  const doc = makeDocument();
  const courses = [
    makeCourse({ id: "c10", name: "MAT 10", documents: [courseDocument("doc-1")] }),
    makeCourse({ id: "c9", name: "mat 9", documents: [courseDocument("doc-1")] }),
  ];

  expect(buildShelfRows([doc], courses).map((row) => row.name)).toEqual(["mat 9", "MAT 10"]);
});
