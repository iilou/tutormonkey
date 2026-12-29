import { makeCourse } from "@/testing/mocks/handlers";

import { neighbourDocument } from "../utils/neighbour-document";

const week2 = { id: "w2", display_name: "Week 2", file_type: "pdf" } as const;
const week10 = { id: "w10", display_name: "Week 10", file_type: "pdf" } as const;
const intro = { id: "intro", display_name: "Intro", file_type: "pdf" } as const;
const course = makeCourse({ id: "c1", documents: [week10, intro, week2] });

test("steps through the course in its reading order", () => {
  expect(neighbourDocument(course, "w10", 1)).toBe("intro");
  expect(neighbourDocument(course, "intro", 1)).toBe("w2");
  expect(neighbourDocument(course, "w2", -1)).toBe("intro");
});

test("stops at both ends", () => {
  expect(neighbourDocument(course, "w10", -1)).toBeNull();
  expect(neighbourDocument(course, "w2", 1)).toBeNull();
});

test("gives nothing for a document outside the course", () => {
  expect(neighbourDocument(course, "elsewhere", 1)).toBeNull();
});
