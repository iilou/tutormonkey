import Link from "next/link";

import { paths } from "@/config/paths";
import type { Citation } from "@/types/api";
import { locationLabel } from "@/utils/locations";

const linkStyle =
  "inline-flex min-h-7 max-w-full items-center rounded-control bg-surface-subtle px-2 py-1 text-left text-xs text-fg-secondary transition-colors duration-150 ease-out hover:bg-hover hover:text-fg";

type CitationLinksProps = {
  citations: Citation[];
  currentDocumentId: string;
  conversationId?: string;
};

export function CitationLinks({ citations, currentDocumentId, conversationId }: CitationLinksProps) {
  return (
    <ul aria-label="Cited sources" className="flex min-w-0 flex-wrap gap-2">
      {citations.map((citation) => (
        <li key={citation.source_id} className="min-w-0 max-w-full wrap-anywhere">
          <CitationLink citation={citation} currentDocumentId={currentDocumentId} conversationId={conversationId} />
        </li>
      ))}
    </ul>
  );
}

function CitationLink({
  citation,
  currentDocumentId,
  conversationId,
}: {
  citation: Citation;
  currentDocumentId: string;
  conversationId?: string;
}) {
  const location = locationLabel(citation.location);

  if (!citation.available || citation.document_id === null) {
    return (
      <span className="text-xs text-fg-muted">
        [{citation.source_id}] Deleted document, {location}
      </span>
    );
  }

  const label = `[${citation.source_id}] ${citation.display_name}, ${location}`;
  const isSameDocument = citation.document_id === currentDocumentId;
  let keptConversationId: string | undefined;
  if (isSameDocument) {
    keptConversationId = conversationId;
  }
  const href = paths.document.getHref(citation.document_id, citation.location, keptConversationId);

  return (
    <Link className={linkStyle} prefetch={false} href={href}>
      {label}
    </Link>
  );
}
