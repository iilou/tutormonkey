"use client";

import { Badge } from "@/components/ui/badge";

import { useCourses } from "../api/get-courses";

export function CoursesBadge() {
  const coursesQuery = useCourses();
  if (!coursesQuery.data) {
    return <Badge aria-hidden="true" className="invisible">…</Badge>;
  }

  const courses = coursesQuery.data;
  const documentIds = new Set(courses.flatMap((course) => course.documents.map((document) => document.id)));

  return <Badge>{`${plural(courses.length, "course")} · ${plural(documentIds.size, "document")}`}</Badge>;
}

function plural(count: number, noun: string) {
  if (count === 1) {
    return `1 ${noun}`;
  }
  return `${count} ${noun}s`;
}
