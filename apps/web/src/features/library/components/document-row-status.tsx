import { CircleAlert, LoaderCircle } from "lucide-react";

import type { DocumentMetadata } from "@/types/api";

import { isIndexing } from "../api/get-documents";

const statusStyles = "inline-flex items-center gap-1.5 text-xs text-fg-secondary [&>svg]:size-3.5";

export function DocumentRowStatus({ document }: { document: DocumentMetadata }) {
  if (document.upload_status === "pending") {
    return <span className={statusStyles}>Upload pending</span>;
  }
  if (document.upload_status === "failed") {
    return <FailedStatus label="Upload failed" />;
  }
  if (isIndexing(document)) {
    return (
      <span className={statusStyles}>
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        Indexing
      </span>
    );
  }
  if (document.index_status === "failed") {
    return <FailedStatus label="Indexing failed" />;
  }
  return null;
}

function FailedStatus({ label }: { label: string }) {
  return (
    <span className={statusStyles}>
      <CircleAlert aria-hidden="true" />
      {label}
    </span>
  );
}
