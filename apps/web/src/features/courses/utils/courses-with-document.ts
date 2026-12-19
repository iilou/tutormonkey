import type { Course } from "@/types/api";

import { sortByName } from "@/utils/sort-by-name";

export function coursesWithDocument(courses: Course[], documentId: string): Course[] {
  const matchingCourses = courses.filter((course) => course.documents.some((document) => document.id === documentId));
  return sortByName(matchingCourses, (course) => course.name);
}
