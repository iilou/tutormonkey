import type { Course, DocumentMetadata } from "@/types/api";
import { sortCourses } from "@/utils/sort-courses";

export type ShelfRow = {
  id: string;
  name: string;
  courseId: string | null;
  documents: DocumentMetadata[];
};

export function buildShelfRows(documents: DocumentMetadata[], courses: Course[]): ShelfRow[] {
  const courseRows = sortCourses(courses).map((course) => ({
    id: course.id,
    name: course.name,
    courseId: course.id,
    documents: documents.filter((document) => document.course_id === course.id),
  }));
  const knownIds = new Set(courses.map((course) => course.id));
  const unknownRow = {
    id: "unknown",
    name: "Documents",
    courseId: null,
    documents: documents.filter((document) => !knownIds.has(document.course_id)),
  };
  return [...courseRows, unknownRow].filter((row) => row.documents.length > 0);
}
