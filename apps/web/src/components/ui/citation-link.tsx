import { Quote } from "lucide-react";
import Link from "next/link";

import { keycapStyles } from "@/components/ui/keycap";
import { paths } from "@/config/paths";
import type { Citation } from "@/types/api";
import { cn } from "@/utils/cn";
import { pageKeycapLabel, shortLocationLabel } from "@/utils/locations";

const inlineChip = cn(
  "relative -top-px mx-0.5 rounded-full bg-hover px-1.5 py-px text-xs whitespace-nowrap text-fg-secondary tabular-nums",
  "[&>svg]:mr-1 [&>svg]:inline [&>svg]:size-2.5 [&>svg]:align-baseline [&>svg]:text-fg-muted",
);
const inactiveChip = cn(inlineChip, "text-fg-disabled [&>svg]:text-fg-disabled");

type CitationLinkProps = {
  sourceId: string;
  citation?: Citation;
  currentDocumentId?: string;
  conversationId?: string;
};

export function CitationLink({ sourceId, citation, currentDocumentId, conversationId }: CitationLinkProps) {
  if (!citation) {
    return (
      <span className={inactiveChip}>
        <Quote aria-hidden="true" />
        {sourceId}
      </span>
    );
  }

  const location = shortLocationLabel(citation.location);
  const keycapLabel = pageKeycapLabel(citation.location);
  const documentId = citation.document_id;

  if (!citation.available || documentId === null) {
    const deletedLabel = `[${sourceId}] Deleted document · ${location}`;
    if (keycapLabel) {
      return (
        <span title={deletedLabel} className={keycapStyles({ isDisabled: true })}>
          <span aria-hidden="true">{keycapLabel}</span>
          <span className="sr-only">{deletedLabel}</span>
        </span>
      );
    }
    return (
      <span title={deletedLabel} className={inactiveChip}>
        <Quote aria-hidden="true" />
        <span aria-hidden="true">{sourceId}</span>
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
  const fullLabel = `[${sourceId}] ${name} · ${location}`;

  if (keycapLabel) {
    return (
      <Link
        className={keycapStyles({ isInteractive: true })}
        prefetch={false}
        href={href}
        title={fullLabel}
        aria-label={fullLabel}
      >
        {keycapLabel}
      </Link>
    );
  }

  return (
    <Link
      className={cn(inlineChip, "transition-colors duration-150 ease-out hover:bg-active hover:text-fg")}
      prefetch={false}
      href={href}
      title={fullLabel}
      aria-label={fullLabel}
    >
      <Quote aria-hidden="true" />
      {sourceId}
    </Link>
  );
}
