import Link from "next/link";

import { surfaceStyles } from "@/components/ui/surface";
import { paths } from "@/config/paths";
import { DocumentCover } from "@/features/library/components/document-cover";
import { cn } from "@/utils/cn";

import type { ShelfRow } from "./shelf-rows";

const trayStyles = surfaceStyles({
  variant: "paper",
  padding: "md",
  className: cn(
    "flex min-h-48 flex-col gap-4 text-left",
    "transition-colors duration-150 ease-out hover:bg-hover",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
  ),
});

type StacksViewProps = {
  stacks: ShelfRow[];
  onShowUncategorised: () => void;
};

export function StacksView({ stacks, onShowUncategorised }: StacksViewProps) {
  return (
    <section aria-label="Courses" className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
      {stacks.map((stack) => {
        if (stack.courseId) {
          return (
            <Link key={stack.id} href={paths.course.getHref(stack.courseId)} className={trayStyles}>
              <TrayContent stack={stack} />
            </Link>
          );
        }
        return (
          <button key={stack.id} type="button" className={trayStyles} onClick={onShowUncategorised}>
            <TrayContent stack={stack} />
          </button>
        );
      })}
    </section>
  );
}

function TrayContent({ stack }: { stack: ShelfRow }) {
  const count = stack.documents.length;
  let countLabel = `${count} documents`;
  if (count === 1) {
    countLabel = "1 document";
  }
  const fannedDocuments = stack.documents.slice(0, 3);
  const isEmpty = count === 0;

  return (
    <>
      <span className="flex min-w-0 flex-col gap-1">
        <span title={stack.name} className="truncate text-base font-medium text-fg">
          {stack.name}
        </span>
        <span className="font-mono text-xs text-fg-muted tabular-nums">{countLabel}</span>
      </span>
      {isEmpty && <span className="mt-auto font-mono text-xs text-fg-muted">No documents yet</span>}
      {!isEmpty && (
        <span className="mt-auto flex items-end">
          {fannedDocuments.map((document, index) => (
            <span
              key={document.id}
              className={cn(
                "relative w-20 shrink-0 rounded-cover shadow-floating",
                index === 0 && "z-3",
                index === 1 && "z-2 -ml-14 rotate-3",
                index === 2 && "z-1 -ml-14 rotate-6",
              )}
            >
              <DocumentCover document={document} size="sm" />
            </span>
          ))}
        </span>
      )}
    </>
  );
}
