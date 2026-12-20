import Link from "next/link";

import { paths } from "@/config/paths";
import { DocumentCover } from "@/features/library/components/document-cover";

import type { ShelfRow } from "./shelf-rows";

export function ShelfView({ rows }: { rows: ShelfRow[] }) {
  return (
    <section aria-label="Documents" className="flex flex-col gap-10">
      {rows.map((row) => (
        <ShelfRowSection key={row.id} row={row} />
      ))}
    </section>
  );
}

function ShelfRowSection({ row }: { row: ShelfRow }) {
  let title = <span>{row.name}</span>;
  if (row.courseId) {
    title = (
      <Link href={paths.course.getHref(row.courseId)} className="hover:text-fg-secondary focus-visible:underline">
        {row.name}
      </Link>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2
        id={shelfRowHeadingId(row.id)}
        tabIndex={-1}
        className="flex min-w-0 items-baseline gap-2.5 text-sm font-medium"
      >
        <span className="min-w-0 truncate">{title}</span>
        <span className="font-mono text-2xs font-normal tracking-normal text-fg-muted tabular-nums">
          {row.documents.length}
        </span>
      </h2>
      <div role="list" aria-label={row.name} className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-4 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] sm:gap-x-5">
        {row.documents.map((document, index) => (
          <DocumentCover key={document.id} document={document} index={index} />
        ))}
      </div>
    </div>
  );
}

export function shelfRowHeadingId(rowId: string) {
  return `shelf-row-${rowId}`;
}
