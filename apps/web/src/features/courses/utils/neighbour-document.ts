import type { Course } from "@/types/api";

import { sortByName } from "@/utils/sort-by-name";

export function neighbourDocument(course: Course, documentId: string, step: -1 | 1): string | null {
  const byId = [...course.documents].sort((a, b) => a.id.localeCompare(b.id));
  const ordered = sortByName(byId, (document) => document.display_name);
  const index = ordered.findIndex((document) => document.id === documentId);
  if (index === -1) {
    return null;
  }
  return ordered[index + step]?.id ?? null;
}
