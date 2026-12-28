import { type FileTypeFilter, filterAndSort, type SortOrder } from "@/features/library/utils/filter-documents";
import type { Course, DocumentMetadata } from "@/types/api";
import { sortCourses } from "@/utils/sort-courses";

export type CourseStack = {
  courseId: string;
  name: string;
  documents: DocumentMetadata[];
};

export function buildStacks(
  allDocuments: DocumentMetadata[],
  courses: Course[],
  search: string,
  fileType: FileTypeFilter,
  sortOrder: SortOrder,
): CourseStack[] {
  const query = search.trim().toLocaleLowerCase("en");

  return sortCourses(courses).flatMap((course) => {
    const members = allDocuments.filter((document) => document.course_id === course.id);
    const nameMatches = course.name.toLocaleLowerCase("en").includes(query);
    let documents = filterAndSort(members, search, fileType, sortOrder);
    if (nameMatches) {
      documents = filterAndSort(members, "", fileType, sortOrder);
    }
    if (documents.length === 0) {
      return [];
    }
    return [{ courseId: course.id, name: course.name, documents }];
  });
}
