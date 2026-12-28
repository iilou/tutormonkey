import type { Course } from "@/types/api";

export function neighbourDocument(course: Course, documentId: string, step: -1 | 1): string | null {
  const index = course.documents.findIndex((document) => document.id === documentId);
  if (index === -1) {
    return null;
  }
  return course.documents[index + step]?.id ?? null;
}
