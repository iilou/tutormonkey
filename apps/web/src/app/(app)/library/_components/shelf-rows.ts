import type { Course, DocumentMetadata } from "@/types/api";
import { sortByName } from "@/utils/sort-by-name";

export const NOT_IN_A_COURSE = "Not in a course";

export const LOOSE_ROW_ID = "none";

export type ShelfRow = {
  id: string;
  name: string;
  courseId: string | null;
  documents: DocumentMetadata[];
};

export function buildShelfRows(documents: DocumentMetadata[], courses: Course[]): ShelfRow[] {
  const coursedIds = new Set<string>();
  const courseRows = sortByName(courses, (course) => course.name).map((course) => {
    const memberIds = new Set(course.documents.map((member) => member.id));
    memberIds.forEach((id) => coursedIds.add(id));
    return {
      id: course.id,
      name: course.name,
      courseId: course.id,
      documents: documents.filter((document) => memberIds.has(document.id)),
    };
  });

  const looseDocuments = documents.filter((document) => !coursedIds.has(document.id));
  const looseRow = { id: LOOSE_ROW_ID, name: NOT_IN_A_COURSE, courseId: null, documents: looseDocuments };
  const rows = [...courseRows, looseRow];
  return rows.filter((row) => row.documents.length > 0);
}
