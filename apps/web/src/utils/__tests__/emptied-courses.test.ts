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

test("Unsorted counts once it has notes to lose", () => {
  const withNotes = { ...unsorted, note_count: 2 };

  expect(findEmptiedCourses({ documents, courses: [withNotes], leavingIds: ["u1"] })).toEqual([withNotes]);
  expect(describeEmptiedCourses([withNotes])).toBe("“Unsorted” has no other documents, so its 2 notes will be deleted.");
});

test("says what goes with each course", () => {
  expect(describeEmptiedCourses([])).toBeNull();
  expect(describeEmptiedCourses([algebra, { ...biology, note_count: 3 }])).toBe(
    "“Algebra” has no other documents, so the course is deleted too. " +
      "“Biology” has no other documents, so the course and its 3 notes are deleted too.",
  );
  expect(describeEmptiedCourses([{ ...algebra, note_count: 1 }])).toContain("the course and its 1 note are deleted too");
});
