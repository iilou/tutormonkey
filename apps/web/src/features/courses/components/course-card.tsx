import Link from "next/link";
import type { ReactNode } from "react";

import { PaperCover } from "@/components/ui/paper-cover";
import { Surface } from "@/components/ui/surface";
import { cn } from "@/utils/cn";

import type { CoveredDocument } from "../hooks/use-cover-urls";

export const FANNED_COUNT = 3;

const targetStyles = cn(
  "block max-w-full cursor-pointer truncate text-left text-base font-medium text-fg",
  "after:absolute after:inset-0 after:rounded-tray focus-visible:outline-none",
  "focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus",
);

type CourseCardProps = {
  name: string;
  documents: CoveredDocument[];
  target: { href: string } | { onSelect: () => void };
  action?: ReactNode;
};

export function CourseCard({ name, documents, target, action }: CourseCardProps) {
  const count = documents.length;
  const isEmpty = count === 0;
  let countLabel = `${count} documents`;
  if (count === 1) {
    countLabel = "1 document";
  }

  return (
    <Surface
      variant="paper"
      padding="md"
      role="listitem"
      className="relative flex min-h-48 min-w-0 flex-col gap-4 transition-colors duration-150 ease-out hover:bg-hover"
    >
      <div className="flex min-w-0 flex-col gap-1">
        {"href" in target && (
          <Link href={target.href} prefetch={false} title={name} className={targetStyles}>
            {name}
          </Link>
        )}
        {"onSelect" in target && (
          <button type="button" title={name} onClick={target.onSelect} className={targetStyles}>
            {name}
          </button>
        )}
        <p className="font-mono text-xs text-fg-muted tabular-nums">{countLabel}</p>
      </div>
      <div className="mt-auto flex items-end justify-between gap-2">
        {isEmpty && <p className="font-mono text-xs text-fg-muted">No documents yet</p>}
        {!isEmpty && <CoverFan documents={documents.slice(0, FANNED_COUNT)} />}
        {action && <div className="relative z-10">{action}</div>}
      </div>
    </Surface>
  );
}

function CoverFan({ documents }: { documents: CoveredDocument[] }) {
  return (
    <div className="flex items-end">
      {documents.map((document, index) => (
        <span
          key={document.id}
          data-testid="course-cover"
          className={cn(
            "relative w-20 shrink-0 rounded-cover bg-surface-elevated shadow-floating ring-1 ring-line",
            index === 0 && "z-3",
            index === 1 && "z-2 -ml-14 rotate-3",
            index === 2 && "z-1 -ml-14 rotate-6",
          )}
        >
          <PaperCover name={document.display_name} fileType={document.file_type} imageUrl={document.cover_url} />
        </span>
      ))}
    </div>
  );
}
