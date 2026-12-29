"use client";

import Link from "next/link";

import { LoadError } from "@/components/ui/load-error";
import { fileTypes } from "@/config/file-types";
import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";

import { useSections } from "../api/get-sections";

export function DocumentContents({ document }: { document: DocumentMetadata }) {
  const isReady = document.index_status === "ready";
  const hasChapters = fileTypes[document.file_type].hasChapters;
  const sectionsQuery = useSections(document.id, { enabled: isReady && hasChapters });
  const sections = sectionsQuery.data ?? [];

  if (sectionsQuery.isLoading) {
    return <ContentsNote>Loading contents…</ContentsNote>;
  }
  if (sectionsQuery.isError && !sectionsQuery.data) {
    return <LoadError message="Couldn’t load the contents." onRetry={sectionsQuery.refetch} />;
  }
  if (sections.length === 0) {
    return <ContentsNote>This document has no headings to list.</ContentsNote>;
  }

  return (
    <ol aria-label="Contents" className="max-h-61 overflow-y-auto">
      {sections.map((section) => (
        <li key={section.id} className="border-t border-line">
          <Link
            href={paths.document.getHref(document.id, { kind: "pdf", page: section.start_page })}
            prefetch={false}
            className="flex min-h-10 items-center justify-between gap-3 px-0.5 text-fg-secondary hover:text-fg focus-visible:-outline-offset-2"
          >
            <span className="min-w-0 break-words">{section.title}</span>
            <span className="shrink-0 pr-2 font-mono text-xs text-fg-muted tabular-nums">{section.start_page}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function ContentsNote({ children }: { children: string }) {
  return <p className="max-w-sm leading-relaxed text-fg-muted">{children}</p>;
}
