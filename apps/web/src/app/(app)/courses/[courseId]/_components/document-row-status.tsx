import { CircleAlert, LoaderCircle } from "lucide-react";

import { isIndexing } from "@/features/library/api/get-documents";
import type { DocumentMetadata } from "@/types/api";

const statusStyles = "inline-flex items-center gap-1.5 text-xs text-fg-secondary [&>svg]:size-3.5";

export function DocumentRowStatus({ document }: { document: DocumentMetadata }) {
  if (isIndexing(document)) {
    return (
      <span className={statusStyles}>
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        Indexing
      </span>
    );
  }
  if (document.index_status === "failed") {
    return (
      <span className={statusStyles}>
        <CircleAlert aria-hidden="true" />
        Indexing failed
      </span>
    );
  }
  return null;
}
