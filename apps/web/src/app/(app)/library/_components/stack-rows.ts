import { type FileTypeFilter, filterAndSort, type SortOrder } from "@/features/library/utils/filter-documents";
import type { Course, DocumentMetadata } from "@/types/api";
import { sortByName } from "@/utils/sort-by-name";

import { LOOSE_ROW_ID, NOT_IN_A_COURSE, type ShelfRow } from "./shelf-rows";

export function buildStacks(
  allDocuments: DocumentMetadata[],
  courses: Course[],
  search: string,
  fileType: FileTypeFilter,
  sortOrder: SortOrder,
): ShelfRow[] {
  const query = search.trim().toLocaleLowerCase("en");
  const coursedIds = new Set(courses.flatMap((course) => course.documents.map((member) => member.id)));

  const courseStacks = sortByName(courses, (course) => course.name).flatMap((course) => {
    const memberIds = new Set(course.documents.map((member) => member.id));
    const members = allDocuments.filter((document) => memberIds.has(document.id));
    const nameMatches = course.name.toLocaleLowerCase("en").includes(query);
    let documents = filterAndSort(members, search, fileType, sortOrder);
    if (nameMatches) {
      documents = filterAndSort(members, "", fileType, sortOrder);
    }
    const isUnfilteredMatch = fileType === "all" && nameMatches;
    const isKept = documents.length > 0 || isUnfilteredMatch;
    if (!isKept) {
      return [];
    }
    return [{ id: course.id, name: course.name, courseId: course.id, documents }];
  });

  const looseDocuments = allDocuments.filter((document) => !coursedIds.has(document.id));
  const visibleLoose = filterAndSort(looseDocuments, search, fileType, sortOrder);
  if (visibleLoose.length === 0) {
    return courseStacks;
  }
  const looseStack = { id: LOOSE_ROW_ID, name: NOT_IN_A_COURSE, courseId: null, documents: visibleLoose };
  return [...courseStacks, looseStack];
}
