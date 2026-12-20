import type { Course } from "@/types/api";

export function courseOfDocument(courses: Course[], documentId: string): Course | undefined {
  return courses.find((course) => course.documents.some((document) => document.id === documentId));
}
