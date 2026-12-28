import type { Course, DocumentMetadata } from "@/types/api";

type LeavingDocuments = {
  documents: DocumentMetadata[];
  courses: Course[];
  leavingIds: string[];
  targetCourseId?: string;
};

export function findEmptiedCourses({ documents, courses, leavingIds, targetCourseId }: LeavingDocuments): Course[] {
  const leaving = new Set(leavingIds);
  return courses.filter((course) => {
    const losesNothing = course.is_unsorted && course.note_count === 0;
    if (losesNothing || course.id === targetCourseId) {
      return false;
    }
    const members = documents.filter((document) => document.course_id === course.id);
    return members.length > 0 && members.every((document) => leaving.has(document.id));
  });
}

export function describeEmptiedCourses(emptied: Course[]): string | null {
  return emptied.map(describeEmptied).join(" ") || null;
}

export function countNotes(course: Course): string {
  if (course.note_count === 1) {
    return "1 note";
  }
  return `${course.note_count} notes`;
}

function describeEmptied(course: Course) {
  const reason = `“${course.name}” has no other documents, so`;
  if (course.is_unsorted) {
    return `${reason} its ${countNotes(course)} will be deleted.`;
  }
  if (course.note_count === 0) {
    return `${reason} the course is deleted too.`;
  }
  return `${reason} the course and its ${countNotes(course)} are deleted too.`;
}
