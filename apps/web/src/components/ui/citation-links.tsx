import Link from "next/link";

import { paths } from "@/config/paths";
import type { Citation, DocumentLocation } from "@/types/api";
import { locationLabel } from "@/utils/locations";

const linkStyle =
  "inline-flex min-h-7 max-w-full items-center rounded-control bg-surface-subtle px-2 py-1 text-left text-xs text-fg-secondary transition-colors duration-150 ease-out hover:bg-hover hover:text-fg";

type CitationLinksProps = {
  citations: Citation[];
  currentDocumentId: string;
  onGoToLocation: (location: DocumentLocation) => void;
};

export function CitationLinks({ citations, currentDocumentId, onGoToLocation }: CitationLinksProps) {
  return (
    <ul aria-label="Cited sources" className="flex min-w-0 flex-wrap gap-2">
      {citations.map((citation) => (
        <li key={citation.source_id} className="min-w-0 max-w-full wrap-anywhere">
          <CitationLink citation={citation} currentDocumentId={currentDocumentId} onGoToLocation={onGoToLocation} />
        </li>
      ))}
    </ul>
  );
}

function CitationLink({
  citation,
  currentDocumentId,
  onGoToLocation,
}: {
  citation: Citation;
  currentDocumentId: string;
  onGoToLocation: (location: DocumentLocation) => void;
}) {
  const label = `[${citation.source_id}] ${citation.title}, ${locationLabel(citation.location)}`;

  if (!citation.available) {
    return <span className="text-xs text-fg-muted">{label} · source deleted</span>;
  }

  if (citation.document_id === currentDocumentId) {
    return (
      <button type="button" className={linkStyle} onClick={() => onGoToLocation(citation.location)}>
        {label}
      </button>
    );
  }

  return (
    <Link className={linkStyle} prefetch={false} href={paths.document.getHref(citation.document_id, citation.location)}>
      {label}
    </Link>
  );
}
