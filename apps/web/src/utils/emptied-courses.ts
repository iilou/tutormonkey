import type { Course, DocumentMetadata } from "@/types/api";

const nameList = new Intl.ListFormat("en", { type: "conjunction" });

type LeavingDocuments = {
  documents: DocumentMetadata[];
  courses: Course[];
  leavingIds: string[];
  targetCourseId?: string;
};

export function findEmptiedCourses({ documents, courses, leavingIds, targetCourseId }: LeavingDocuments): Course[] {
  const leaving = new Set(leavingIds);
  return courses.filter((course) => {
    if (course.is_unsorted || course.id === targetCourseId) {
      return false;
    }
    const members = documents.filter((document) => document.course_id === course.id);
    return members.length > 0 && members.every((document) => leaving.has(document.id));
  });
}

export function describeEmptiedCourses(emptied: Course[]): string | null {
  if (emptied.length === 0) {
    return null;
  }
  const names = nameList.format(emptied.map((course) => `“${course.name}”`));
  if (emptied.length === 1) {
    return `${names} has no other documents, so the course is deleted too.`;
  }
  return `${names} have no other documents, so those courses are deleted too.`;
}
