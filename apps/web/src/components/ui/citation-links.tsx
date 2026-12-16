import { Quote } from "lucide-react";
import Link from "next/link";

import { paths } from "@/config/paths";
import type { Citation } from "@/types/api";
import { shortLocationLabel } from "@/utils/locations";

import { chipStyles } from "./chip";

type CitationLinksProps = {
  citations: Citation[];
  currentDocumentId: string;
  conversationId?: string;
};

export function CitationLinks({ citations, currentDocumentId, conversationId }: CitationLinksProps) {
  return (
    <ul aria-label="Cited sources" className="flex min-w-0 flex-wrap gap-2">
      {citations.map((citation) => (
        <li key={citation.source_id} className="flex">
          <CitationLink
            citation={citation}
            currentDocumentId={currentDocumentId}
            conversationId={conversationId}
          />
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
  const location = shortLocationLabel(citation.location);
  const documentId = citation.document_id;

  if (!citation.available || documentId === null) {
    const deletedLabel = `[${citation.source_id}] Deleted document · ${location}`;
    return (
      <span
        title={deletedLabel}
        className={chipStyles({ tone: "dashed", size: "md", className: "text-fg-disabled [&>svg]:text-fg-disabled" })}
      >
        <Quote aria-hidden="true" />
        <span aria-hidden="true">{citation.source_id}</span>
        <span className="sr-only">{deletedLabel}</span>
      </span>
    );
  }

  const name = citation.display_name ?? "Untitled document";
  const isSameDocument = documentId === currentDocumentId;
  let keptConversationId: string | undefined;
  if (isSameDocument) {
    keptConversationId = conversationId;
  }
  const href = paths.document.getHref(documentId, citation.location, keptConversationId);
  const fullLabel = `[${citation.source_id}] ${name} · ${location}`;

  return (
    <Link
      className={chipStyles({ tone: "source", size: "md", className: "tabular-nums" })}
      prefetch={false}
      href={href}
      title={fullLabel}
      aria-label={fullLabel}
    >
      <Quote aria-hidden="true" />
      {citation.source_id}
    </Link>
  );
}
