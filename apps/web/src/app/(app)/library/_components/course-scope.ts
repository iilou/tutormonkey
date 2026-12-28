import type { Course, DocumentMetadata } from "@/types/api";

export type CourseScope = {
  documents: DocumentMetadata[];
  courses: Course[];
};

export function scopeToCourse(documents: DocumentMetadata[], courses: Course[], courseFilter: string | null): CourseScope {
  const chosenCourse = courses.find((course) => course.id === courseFilter);
  if (!chosenCourse) {
    return { documents, courses };
  }
  return {
    documents: documents.filter((document) => document.course_id === chosenCourse.id),
    courses: [chosenCourse],
  };
}
