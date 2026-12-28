import { makeCourse, makeDocument } from "@/testing/mocks/handlers";

import { describeEmptiedCourses, findEmptiedCourses } from "../emptied-courses";

const algebra = makeCourse({ id: "alg", name: "Algebra" });
const biology = makeCourse({ id: "bio", name: "Biology" });
const unsorted = makeCourse({ id: "uns", name: "Unsorted", is_unsorted: true });
const courses = [algebra, biology, unsorted];
const documents = [
  makeDocument({ id: "a1", course_id: "alg" }),
  makeDocument({ id: "a2", course_id: "alg", upload_status: "pending" }),
  makeDocument({ id: "b1", course_id: "bio" }),
  makeDocument({ id: "u1", course_id: "uns" }),
];

test.each([
  { leavingIds: ["a1"], emptied: [] },
  { leavingIds: ["a1", "a2"], emptied: [algebra] },
  { leavingIds: ["a1", "a2", "b1"], emptied: [algebra, biology] },
  { leavingIds: ["u1"], emptied: [] },
  { leavingIds: [], emptied: [] },
])("$leavingIds leaving empties $emptied.length courses", ({ leavingIds, emptied }) => {
  expect(findEmptiedCourses({ documents, courses, leavingIds })).toEqual(emptied);
});

test("the course that receives the documents is never emptied", () => {
  expect(findEmptiedCourses({ documents, courses, leavingIds: ["b1"], targetCourseId: "bio" })).toEqual([]);
});

test("names every course that goes", () => {
  expect(describeEmptiedCourses([])).toBeNull();
  expect(describeEmptiedCourses([algebra])).toContain("“Algebra” has no other documents");
  expect(describeEmptiedCourses([algebra, biology])).toContain("“Algebra” and “Biology” have no other documents");
});
