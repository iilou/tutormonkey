"use client";

import { ChevronRight, FileText, Pin } from "lucide-react";
import Link from "next/link";

import { IconButton, buttonStyles } from "@/components/ui/button";
import { paths } from "@/config/paths";
import type { Course, CourseDocument } from "@/types/api";
import { cn } from "@/utils/cn";

import { useCourses } from "../api/get-courses";
import { coursesWithDocument } from "../utils/courses-with-document";
import { sortByName } from "../utils/sort-by-name";

const EDGE_PADDING = "px-4 sm:px-6";

type CourseShelfProps = {
  documentId: string;
  currentCourseId: string | null;
  onPinCourse: (courseId: string | null) => void;
};

export function CourseShelf({ documentId, currentCourseId, onPinCourse }: CourseShelfProps) {
  const coursesQuery = useCourses();

  if (coursesQuery.isPending) {
    return (
      <p role="status" className={cn("py-4 text-fg-muted", EDGE_PADDING)}>
        Loading courses…
      </p>
    );
  }

  if (coursesQuery.isError) {
    return (
      <p role="alert" className={cn("py-4 text-danger", EDGE_PADDING)}>
        Couldn’t load your courses.{" "}
        <button type="button" className="underline underline-offset-2" onClick={() => coursesQuery.refetch()}>
          Retry courses
        </button>
      </p>
    );
  }

  const courses = coursesWithDocument(coursesQuery.data, documentId);
  if (courses.length === 0) {
    return (
      <div className={cn("flex flex-col items-start gap-2 py-4", EDGE_PADDING)}>
        <p className="text-fg-muted">Not in any course yet.</p>
        <Link href={paths.courses.getHref()} prefetch={false} className="text-fg underline underline-offset-4">
          Go to courses
        </Link>
      </div>
    );
  }

  return (
    <nav aria-label="Courses with this document" className="flex flex-col divide-y divide-line">
      {courses.map((course) => (
        <ShelfCourse
          key={course.id}
          course={course}
          documentId={documentId}
          isCurrentCourse={course.id === currentCourseId}
          onPinCourse={onPinCourse}
        />
      ))}
    </nav>
  );
}

type ShelfCourseProps = {
  course: Course;
  documentId: string;
  isCurrentCourse: boolean;
  onPinCourse: (courseId: string | null) => void;
};

function ShelfCourse({ course, documentId, isCurrentCourse, onPinCourse }: ShelfCourseProps) {
  const headingId = `shelf-course-${course.id}`;
  const documents = sortByName(course.documents, (document) => document.display_name);
  let pinLabel = "Set as current course";
  let pinnedCourseId: string | null = course.id;
  if (isCurrentCourse) {
    pinLabel = "Unset current course";
    pinnedCourseId = null;
  }

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col py-3">
      <div className={cn("flex min-w-0 items-center gap-2", EDGE_PADDING)}>
        <h2
          id={headingId}
          title={course.name}
          className="h-8 min-w-0 flex-1 truncate text-sm leading-8 font-medium text-fg-secondary"
        >
          {course.name}
        </h2>
        <IconButton
          label={pinLabel}
          size="sm"
          aria-pressed={isCurrentCourse}
          onClick={() => onPinCourse(pinnedCourseId)}
          className={cn(!isCurrentCourse && "text-fg-muted", isCurrentCourse && "text-fg [&_svg]:fill-current")}
        >
          <Pin />
        </IconButton>
      </div>
      <ul className="flex min-w-0 flex-col">
        {documents.map((document) => (
          <li key={document.id} className="min-w-0">
            <ShelfDocument document={document} isCurrent={document.id === documentId} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ShelfDocument({ document, isCurrent }: { document: CourseDocument; isCurrent: boolean }) {
  const rowStyles = buttonStyles({
    variant: "ghost",
    size: "lg",
    className: "flex w-full min-w-0 justify-start rounded-none ps-8 pe-4 focus-visible:-outline-offset-2 sm:ps-10 sm:pe-6",
  });
  const name = <span className="min-w-0 flex-1 truncate text-left">{document.display_name}</span>;

  if (isCurrent) {
    return (
      <span aria-current="page" title={document.display_name} className={cn(rowStyles, "bg-active text-fg hover:bg-active")}>
        <FileText aria-hidden="true" />
        {name}
      </span>
    );
  }

  return (
    <Link href={paths.document.getHref(document.id)} prefetch={false} title={document.display_name} className={rowStyles}>
      <FileText aria-hidden="true" />
      {name}
      <ChevronRight aria-hidden="true" />
    </Link>
  );
}
