import Link from "next/link";

import { documentLocationLabel, sourceHref, type Citation, type NavigateToSource } from "@/lib/document-location";

export function CitationLinks({ citations, documentId, onNavigate }: {
  citations: Citation[];
  documentId: string;
  onNavigate: NavigateToSource;
}) {
  const className = "button min-h-8 max-w-full whitespace-normal bg-accent px-2 text-left text-xs text-accent-foreground hover:border-input";
  return (
    <ul aria-label="Cited sources" className="flex min-w-0 flex-wrap gap-2">
      {citations.map((source) => {
        const label = `[${source.source_id}] ${source.title}, ${documentLocationLabel(source.location)}`;
        return (
          <li key={source.source_id} className="min-w-0 max-w-full wrap-anywhere">
            {source.document_id === documentId
              ? <button type="button" className={className} onClick={() => onNavigate(source.location)}>{label}</button>
              : (
                <Link className={className} prefetch={false} href={sourceHref(source.document_id, source.location)}
                  onNavigate={() => onNavigate(source.location, true)}>
                  {label}
                </Link>
              )}
          </li>
        );
      })}
    </ul>
  );
}
