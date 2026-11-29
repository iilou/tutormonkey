"use client";

import { Button } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";

import { useRetryIndexing } from "../api/retry-indexing";

const labels = {
  queued: "Indexing queued",
  processing: "Indexing in progress",
  ready: "Index ready",
  failed: "Indexing failed",
};

export function IndexStatus({ document }: { document: DocumentMetadata }) {
  const retryIndexing = useRetryIndexing();
  const status = document.index_status;
  if (!status) {
    return null;
  }

  const isFailed = status === "failed";
  let retryLabel = "Retry indexing";
  if (retryIndexing.isPending) {
    retryLabel = "Retrying…";
  }

  return (
    <div className="min-w-0 text-xs text-fg-muted">
      <div role="status">
        <span className={cn(isFailed && "text-danger")}>{labels[status]}</span>
        {isFailed && document.index_error && <p className="mt-1">{document.index_error}</p>}
      </div>
      {isFailed && (
        <Button
          variant="secondary"
          size="sm"
          className="mt-2"
          onClick={() => retryIndexing.mutate(document.id)}
          disabled={retryIndexing.isPending}
        >
          {retryLabel}
        </Button>
      )}
      {retryIndexing.error && (
        <p role="alert" className="text-danger">
          {retryIndexing.error.message}
        </p>
      )}
    </div>
  );
}
