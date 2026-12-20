import type { Course, DocumentMetadata } from "@/types/api";

import { LOOSE_ROW_ID } from "./shelf-rows";

export type CourseScope = {
  documents: DocumentMetadata[];
  courses: Course[];
};

export function scopeToCourse(documents: DocumentMetadata[], courses: Course[], courseFilter: string | null): CourseScope {
  if (courseFilter === null) {
    return { documents, courses };
  }
  if (courseFilter === LOOSE_ROW_ID) {
    const coursedIds = memberIds(courses);
    const looseDocuments = documents.filter((document) => !coursedIds.has(document.id));
    return { documents: looseDocuments, courses: [] };
  }
  const chosenCourses = courses.filter((course) => course.id === courseFilter);
  const chosenIds = memberIds(chosenCourses);
  const chosenDocuments = documents.filter((document) => chosenIds.has(document.id));
  return { documents: chosenDocuments, courses: chosenCourses };
}

export function countLoose(documents: DocumentMetadata[], courses: Course[]) {
  const coursedIds = memberIds(courses);
  return documents.filter((document) => !coursedIds.has(document.id)).length;
}

function memberIds(courses: Course[]) {
  return new Set(courses.flatMap((course) => course.documents.map((member) => member.id)));
}
