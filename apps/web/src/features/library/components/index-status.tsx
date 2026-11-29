"use client";

import type { DocumentMetadata } from "@/types/api";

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

  return (
    <div className="min-w-0 text-xs text-muted-foreground">
      <div role="status">
        <span className={isFailed ? "font-medium text-destructive" : undefined}>{labels[status]}</span>
        {isFailed && document.index_error && <p>{document.index_error}</p>}
      </div>
      {isFailed && (
        <button
          type="button"
          onClick={() => retryIndexing.mutate(document.id)}
          disabled={retryIndexing.isPending}
          className="button mt-1 min-h-8 px-2 text-xs"
        >
          {retryIndexing.isPending ? "Retrying…" : "Retry indexing"}
        </button>
      )}
      {retryIndexing.error && (
        <p role="alert" className="text-destructive">
          {retryIndexing.error.message}
        </p>
      )}
    </div>
  );
}
