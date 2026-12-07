"use client";

import { RotateCw } from "lucide-react";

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
  if (!document.index_status) {
    return null;
  }
  if (layout === "inline") {
    return <InlineIndexStatus document={document} />;
  }
  return <StackedIndexStatus document={document} />;
}

function StackedIndexStatus({ document }: { document: DocumentMetadata }) {
  const retryIndexing = useRetryIndexing();
  const status = document.index_status;
  if (!status) {
    return null;
  }

  const isFailed = status === "failed";
  const canReindex = status === "ready" || isFailed;
  let reindexLabel = `Re-index ${document.display_name}`;
  if (isFailed) {
    reindexLabel = `Retry indexing ${document.display_name}`;
  }

  return (
    <div className="min-w-0 text-xs text-fg-muted">
      <div className="flex items-center gap-2">
        <span
          role="status"
          className={cn(
            "font-medium",
            isFailed && "text-danger",
            !isFailed && "inline-flex h-5 items-center rounded-full bg-surface-subtle px-2",
          )}
        >
          {labels[status]}
        </span>
        {canReindex && (
          <button
            type="button"
            aria-label={reindexLabel}
            title={reindexLabel}
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-subtle text-fg-muted transition-colors duration-150 hover:text-fg disabled:opacity-50"
            onClick={() => retryIndexing.mutate(document.id)}
            disabled={retryIndexing.isPending}
          >
            <RotateCw aria-hidden="true" className="size-3" />
          </button>
        )}
      </div>
      {isFailed && document.index_error && (
        <p className="mt-1" title={document.index_error}>
          {document.index_error}
        </p>
      )}
      {retryIndexing.error && (
        <p role="alert" className="mt-1 text-danger" title={retryIndexing.error.message}>
          {retryIndexing.error.message}
        </p>
      )}
    </div>
  );
}

function InlineIndexStatus({ document }: { document: DocumentMetadata }) {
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
    <div className="flex min-w-0 shrink-0 items-center gap-2 ps-2 text-xs text-fg-muted">
      <div role="status" className="flex items-center gap-2">
        <span aria-hidden="true" className={cn("size-2 rounded-full bg-fg-muted", isFailed && "bg-danger")} />
        <span className={cn("sr-only font-medium sm:not-sr-only", isFailed && "text-danger")}>{labels[status]}</span>
        {isFailed && document.index_error && (
          <p className="mt-0 sr-only lg:not-sr-only" title={document.index_error}>
            <span className="block max-w-64 truncate text-xs">{document.index_error}</span>
          </p>
        )}
      </div>
      {isFailed && (
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => retryIndexing.mutate(document.id)}
          disabled={retryIndexing.isPending}
        >
          {retryLabel}
        </Button>
      )}
      {retryIndexing.error && (
        <p role="alert" className="max-w-48 truncate text-danger" title={retryIndexing.error.message}>
          {retryIndexing.error.message}
        </p>
      )}
    </div>
  );
}
