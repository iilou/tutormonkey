import { BookOpen, RefreshCw, X } from "lucide-react";
import Link from "next/link";

import { Button, ButtonLink } from "@/components/ui/button";
import { fileTypes } from "@/config/file-types";
import { paths } from "@/config/paths";
import { isIndexing } from "@/features/library/api/get-documents";
import { useRetryIndexing } from "@/features/library/api/retry-indexing";
import { useSections } from "@/features/reader/api/get-sections";
import type { DocumentMetadata } from "@/types/api";

type DocumentDetailsProps = {
  document: DocumentMetadata;
  isRemoving: boolean;
  onRemove: () => void;
};

export function DocumentDetails({ document, isRemoving, onRemove }: DocumentDetailsProps) {
  const retryIndexing = useRetryIndexing();
  const isBusy = retryIndexing.isPending || isIndexing(document);

  return (
    <div className="flex min-h-0 animate-fade-in flex-col gap-4 overflow-hidden p-0.5">
      <DocumentContents document={document} />
      <div className="mt-auto flex flex-wrap items-center gap-2">
        <ButtonLink href={paths.document.getHref(document.id)} prefetch={false} variant="primary" size="md">
          <BookOpen />
          Open
        </ButtonLink>
        <Button variant="pill" size="md" disabled={isBusy} onClick={() => retryIndexing.mutate(document.id)}>
          <RefreshCw />
          Reindex
        </Button>
        <Button variant="ghost" size="md" className="ml-auto" disabled={isRemoving} onClick={onRemove}>
          <X />
          Remove from course
        </Button>
      </div>
      {retryIndexing.error && (
        <p role="alert" className="text-xs text-danger">
          {retryIndexing.error.message}
        </p>
      )}
    </div>
  );
}

function DocumentContents({ document }: { document: DocumentMetadata }) {
  const isReady = document.index_status === "ready";
  const hasChapters = fileTypes[document.file_type].hasChapters;
  const sectionsQuery = useSections(document.id, { enabled: isReady && hasChapters });
  const sections = sectionsQuery.data ?? [];

  if (isIndexing(document)) {
    return <ContentsNote>Contents will appear here once indexing finishes.</ContentsNote>;
  }
  if (document.index_status === "failed") {
    return (
      <ContentsNote>
        {document.index_error ?? "Reindex to try again. If it fails twice, upload a fresh copy."}
      </ContentsNote>
    );
  }
  if (sectionsQuery.isLoading) {
    return <ContentsNote>Loading contents…</ContentsNote>;
  }
  if (sectionsQuery.isError) {
    return <ContentsNote>Couldn’t load the contents.</ContentsNote>;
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
