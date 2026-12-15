import { makeCourse } from "@/testing/mocks/handlers";

import { neighbourDocument } from "../utils/neighbour-document";

const week2 = { id: "w2", display_name: "Week 2", file_type: "pdf" } as const;
const week10 = { id: "w10", display_name: "Week 10", file_type: "pdf" } as const;
const intro = { id: "intro", display_name: "Intro", file_type: "pdf" } as const;
const courses = [makeCourse({ id: "c1", documents: [week10, intro, week2] })];

test("steps through the course in natural name order", () => {
  expect(neighbourDocument(courses, "c1", "intro", 1)).toBe("w2");
  expect(neighbourDocument(courses, "c1", "w2", 1)).toBe("w10");
  expect(neighbourDocument(courses, "c1", "w10", -1)).toBe("w2");
});

test("stops at both ends", () => {
  expect(neighbourDocument(courses, "c1", "intro", -1)).toBeNull();
  expect(neighbourDocument(courses, "c1", "w10", 1)).toBeNull();
});

test("gives nothing without a known course holding the document", () => {
  expect(neighbourDocument(courses, null, "intro", 1)).toBeNull();
  expect(neighbourDocument(courses, "missing", "intro", 1)).toBeNull();
  expect(neighbourDocument(courses, "c1", "elsewhere", 1)).toBeNull();
});

test("documents with the same name keep a fixed order", () => {
  const first = { id: "a", display_name: "Notes", file_type: "pdf" } as const;
  const second = { id: "b", display_name: "Notes", file_type: "pdf" } as const;
  const twins = [makeCourse({ id: "c1", documents: [second, first] })];

  expect(neighbourDocument(twins, "c1", "a", 1)).toBe("b");
  expect(neighbourDocument(twins, "c1", "b", -1)).toBe("a");
});
