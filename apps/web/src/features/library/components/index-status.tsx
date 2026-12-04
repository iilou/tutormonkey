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

type IndexStatusProps = {
  document: DocumentMetadata;
  layout?: "stacked" | "inline";
};

export function IndexStatus({ document, layout = "stacked" }: IndexStatusProps) {
  const retryIndexing = useRetryIndexing();
  const status = document.index_status;
  if (!status) {
    return null;
  }

  const isInline = layout === "inline";
  const isFailed = status === "failed";
  const isPill = !isInline && !isFailed;
  let retryLabel = "Retry indexing";
  if (retryIndexing.isPending) {
    retryLabel = "Retrying…";
  }

  return (
    <div className={cn("min-w-0 text-xs text-fg-muted", isInline && "flex shrink-0 items-center gap-2 ps-2")}>
      <div role="status" className={cn(isInline && "flex items-center gap-2")}>
        {isInline && (
          <span aria-hidden="true" className={cn("size-2 rounded-full bg-fg-muted", isFailed && "bg-danger")} />
        )}
        <span
          className={cn(
            isFailed && "text-danger",
            isInline && "sr-only sm:not-sr-only",
            isPill && "inline-flex h-5 items-center rounded-full bg-surface-subtle px-2",
            "font-medium"
          )}
        >
          {labels[status]}
        </span>
        {isFailed && document.index_error && (
          <p className={cn("mt-0", isInline && "sr-only lg:not-sr-only")} title={document.index_error}>
            <span className={cn(isInline && "block max-w-64 truncate text-xs")}>{document.index_error}</span>
          </p>
        )}
      </div>
      {isFailed && (
        <Button
          variant="outline"
          size="sm"
          className={cn(!isInline && "mt-2", isInline && "shrink-0")}
          onClick={() => retryIndexing.mutate(document.id)}
          disabled={retryIndexing.isPending}
        >
          {retryLabel}
        </Button>
      )}
      {retryIndexing.error && (
        <p role="alert" className={cn("text-danger", isInline && "max-w-48 truncate")} title={retryIndexing.error.message}>
          {retryIndexing.error.message}
        </p>
      )}
    </div>
  );
}
