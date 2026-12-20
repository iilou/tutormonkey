import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { Surface } from "@/components/ui/surface";
import { PaperCover } from "@/components/ui/paper-cover";
import { paths } from "@/config/paths";
import type { Course } from "@/types/api";
import { cn } from "@/utils/cn";
import { sortByName } from "@/utils/sort-by-name";

import { CourseDocumentsButton } from "./course-documents-button";
import { DeleteCourseButton } from "./delete-course-button";
import { RenameCourseButton } from "./rename-course-button";

export const PREVIEW_COUNT = 4;
const STAGGER_MS = 40;
const MAX_STAGGERED = 12;

export function CourseCell({ course, index = 0 }: { course: Course; index?: number }) {
  const documentCount = course.documents.length;
  const hasDocuments = documentCount > 0;
  const previewDocuments = sortByName(course.documents, (document) => document.display_name).slice(0, PREVIEW_COUNT);
  const hiddenCount = documentCount - previewDocuments.length;

  return (
    <Surface
      variant="paper"
      padding="lg"
      role="listitem"
      style={{ animationDelay: `${Math.min(index, MAX_STAGGERED) * STAGGER_MS}ms` }}
      className={cn(
        "group relative flex min-w-0 animate-card-in flex-col gap-4",
        "transition-[transform,border-color] duration-300 ease-out-soft hover:-translate-y-0.5 hover:border-line-strong",
      )}
    >
      <div className="flex min-w-0 items-baseline gap-2">
        <CourseName course={course} hasDocuments={hasDocuments} />
        <p className="shrink-0 font-mono text-2xs text-fg-muted tabular-nums">{documentCountLabel(documentCount)}</p>
        {hasDocuments && (
          <ArrowUpRight
            aria-hidden="true"
            data-testid="open-icon"
            className="ml-auto size-4 shrink-0 self-center text-fg-muted transition-colors duration-150 ease-out group-focus-within:text-fg group-hover:text-fg"
          />
        )}
      </div>
      {!hasDocuments && <p className="text-fg-muted">No documents yet</p>}
      {hasDocuments && (
        <ul className="grid grid-cols-4 gap-2">
          {previewDocuments.map((document) => (
            <li key={document.id} data-testid="course-document-name" className="min-w-0">
              <PaperCover name={document.display_name} fileType={document.file_type} size="sm" />
            </li>
          ))}
        </ul>
      )}
      <div className="relative z-10 mt-auto flex items-center justify-between gap-2">
        <span className="font-mono text-xs text-fg-muted">{hiddenCount > 0 && `+ ${hiddenCount} more`}</span>
        <Surface isRow padding="xs">
          <CourseDocumentsButton course={course} />
          <RenameCourseButton course={course} />
          <DeleteCourseButton course={course} />
        </Surface>
      </div>
    </Surface>
  );
}

function CourseName({ course, hasDocuments }: { course: Course; hasDocuments: boolean }) {
  const nameStyles = "min-w-0 truncate text-sm font-semibold text-fg";
  if (!hasDocuments) {
    return (
      <p title={course.name} data-course-name className={nameStyles}>
        {course.name}
      </p>
    );
  }
  return (
    <Link
      href={paths.course.getHref(course.id)}
      prefetch={false}
      title={course.name}
      data-course-name
      className={`${nameStyles} after:absolute after:inset-0 after:rounded-tray focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus`}
    >
      {course.name}
    </Link>
  );
}

function documentCountLabel(count: number) {
  if (count === 1) {
    return "1 document";
  }
  return `${count} documents`;
}
