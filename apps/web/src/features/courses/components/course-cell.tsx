import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Cell } from "@/components/ui/cell";
import { paths } from "@/config/paths";
import type { Course } from "@/types/api";

import { sortByName } from "../utils/sort-by-name";
import { CourseDocumentsButton } from "./course-documents-button";
import { DeleteCourseButton } from "./delete-course-button";
import { RenameCourseButton } from "./rename-course-button";

const PREVIEW_COUNT = 3;

export function CourseCell({ course }: { course: Course }) {
  const documentCount = course.documents.length;
  const hasDocuments = documentCount > 0;
  const previewDocuments = sortByName(course.documents, (document) => document.display_name).slice(0, PREVIEW_COUNT);
  const hiddenCount = documentCount - previewDocuments.length;

  return (
    <Cell role="listitem" interactive={hasDocuments} className="group relative gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex min-w-0 items-center justify-between gap-3">
          {hasDocuments && (
            <Link
              href={paths.course.getHref(course.id)}
              prefetch={false}
              title={course.name}
              data-course-name
              className="truncate font-medium text-fg after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-fg-muted"
            >
              {course.name}
            </Link>
          )}
          {!hasDocuments && (
            <p title={course.name} data-course-name className="truncate font-medium text-fg">
              {course.name}
            </p>
          )}
          {hasDocuments && (
            <ArrowUpRight
              aria-hidden="true"
              data-testid="open-icon"
              className="size-4 shrink-0 text-fg-muted transition-colors duration-150 ease-out group-focus-within:text-fg group-hover:text-fg"
            />
          )}
        </div>
        <p className="text-xs text-fg-muted tabular-nums">{documentCountLabel(documentCount)}</p>
      </div>
      {hasDocuments && (
        <ul className="flex min-w-0 flex-col gap-1">
          {previewDocuments.map((document) => (
            <li
              key={document.id}
              title={document.display_name}
              data-testid="course-document-name"
              className="truncate text-fg-secondary"
            >
              {document.display_name}
            </li>
          ))}
          {hiddenCount > 0 && <li className="text-fg-muted">+ {hiddenCount} more</li>}
        </ul>
      )}
      <div className="relative z-10 mt-auto -mr-2 flex items-start justify-end gap-1 border-t border-line-faint pt-3">
        <CourseDocumentsButton course={course} />
        <RenameCourseButton course={course} />
        <DeleteCourseButton course={course} />
      </div>
    </Cell>
  );
}

function documentCountLabel(count: number) {
  if (count === 0) {
    return "No documents";
  }
  if (count === 1) {
    return "1 document";
  }
  return `${count} documents`;
}
