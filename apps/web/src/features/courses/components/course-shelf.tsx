"use client";

import Link from "next/link";

import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { PaperCover } from "@/components/ui/paper-cover";
import { Surface } from "@/components/ui/surface";
import { paths } from "@/config/paths";
import type { Course } from "@/types/api";
import { cn } from "@/utils/cn";
import { sortByName } from "@/utils/sort-by-name";

import { useCourses } from "../api/get-courses";
import { type CoveredDocument, useCoverUrls } from "../hooks/use-cover-urls";
import { courseOfDocument } from "../utils/course-of-document";

const EDGE_PADDING = "px-3 sm:px-4";

export function CourseShelf({ documentId }: { documentId: string }) {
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
      <div className={cn("py-4", EDGE_PADDING)}>
        <LoadError message="Couldn’t load your courses." onRetry={coursesQuery.refetch} />
      </div>
    );
  }

  const course = courseOfDocument(coursesQuery.data, documentId);
  if (!course) {
    return (
      <div className={EDGE_PADDING}>
        <EmptyState size="panel" title="Not in a course yet" message="Add it to a course to see its other files here.">
          <ButtonLink href={paths.courses.getHref()} prefetch={false} size="sm">
            Go to courses
          </ButtonLink>
        </EmptyState>
      </div>
    );
  }

  return (
    <nav aria-label="Course of this document" className={EDGE_PADDING}>
      <ShelfCourse course={course} documentId={documentId} />
    </nav>
  );
}

function ShelfCourse({ course, documentId }: { course: Course; documentId: string }) {
  const headingId = `shelf-course-${course.id}`;
  const withCovers = useCoverUrls();
  const documents = withCovers(sortByName(course.documents, (document) => document.display_name));

  return (
    <Surface as="section" padding="sm" aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <h2
        id={headingId}
        title={course.name}
        className="min-w-0 truncate ps-1 text-sm leading-8 font-medium text-fg-secondary"
      >
        {course.name}
      </h2>
      <ul className="flex min-w-0 flex-col gap-1">
        {documents.map((document) => (
          <li key={document.id} className="min-w-0">
            <ShelfDocument document={document} isCurrent={document.id === documentId} />
          </li>
        ))}
      </ul>
    </Surface>
  );
}

const ROW_STYLES = "relative flex min-w-0 items-center gap-3 rounded-control p-1.5 text-sm text-fg-secondary";
const CURRENT_BAR =
  "bg-active text-fg before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-fg";
const LINK_HOVER = "transition-colors duration-150 ease-out hover:bg-hover hover:text-fg";

function ShelfDocument({ document, isCurrent }: { document: CoveredDocument; isCurrent: boolean }) {
  const content = (
    <>
      <span aria-hidden="true" className="w-9 shrink-0">
        <PaperCover name={document.display_name} fileType={document.file_type} size="xs" imageUrl={document.cover_url} />
      </span>
      <span className="min-w-0 flex-1 truncate text-left">{document.display_name}</span>
    </>
  );

  if (isCurrent) {
    return (
      <span aria-current="page" title={document.display_name} className={cn(ROW_STYLES, CURRENT_BAR)}>
        {content}
      </span>
    );
  }

  return (
    <Link
      href={paths.document.getHref(document.id)}
      prefetch={false}
      title={document.display_name}
      className={cn(ROW_STYLES, LINK_HOVER)}
    >
      {content}
    </Link>
  );
}
