import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { ControlTray } from "@/components/ui/control-tray";
import { PaperCover } from "@/components/ui/paper-cover";
import { paths } from "@/config/paths";
import type { Course } from "@/types/api";
import { sortByName } from "@/utils/sort-by-name";

import { CourseDocumentsButton } from "./course-documents-button";
import { DeleteCourseButton } from "./delete-course-button";
import { RenameCourseButton } from "./rename-course-button";

const PREVIEW_COUNT = 4;

export function CourseCell({ course }: { course: Course }) {
  const documentCount = course.documents.length;
  const hasDocuments = documentCount > 0;
  const previewDocuments = sortByName(course.documents, (document) => document.display_name).slice(0, PREVIEW_COUNT);
  const hiddenCount = documentCount - previewDocuments.length;

  return (
    <div
      role="listitem"
      className="group relative flex min-w-0 flex-col gap-4 rounded-tray bg-surface p-5 surface-grain edge-lit"
    >
      <div className="flex min-w-0 items-baseline gap-2">
        <CourseName course={course} hasDocuments={hasDocuments} />
        <p className="shrink-0 font-mono text-xs text-fg-muted tabular-nums">{documentCountLabel(documentCount)}</p>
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
        <ControlTray>
          <CourseDocumentsButton course={course} />
          <RenameCourseButton course={course} />
          <DeleteCourseButton course={course} />
        </ControlTray>
      </div>
    </div>
  );
}

function CourseName({ course, hasDocuments }: { course: Course; hasDocuments: boolean }) {
  const nameStyles = "min-w-0 truncate text-base font-semibold tracking-[-0.02em] text-fg";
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
      className={`${nameStyles} after:absolute after:inset-0 after:rounded-tray focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent`}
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
