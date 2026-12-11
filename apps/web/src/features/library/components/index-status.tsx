"use client";

import { RotateCw } from "lucide-react";

import { Button, IconButton } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";
import { cn } from "@/utils/cn";

import { useRetryIndexing } from "../api/retry-indexing";

type IndexState = NonNullable<DocumentMetadata["index_status"]>;

const labels: Record<IndexState, string> = {
  queued: "Indexing queued",
  processing: "Indexing in progress",
  ready: "Index ready",
  failed: "Indexing failed",
};

const dotColors: Record<IndexState, string> = {
  queued: "bg-fg-muted",
  processing: "bg-fg-muted",
  ready: "bg-success",
  failed: "bg-danger",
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

  return (
    <div className="min-w-0 text-xs text-fg-muted">
      <div className="flex h-7 items-center gap-1">
        <span role="status" title={labels[status]} className="flex size-4 shrink-0 items-center justify-center">
          <StatusDot status={status} />
          <span className="sr-only">{labels[status]}</span>
        </span>
        {canReindex && (
          <IconButton
            label={`Re-index ${document.display_name}`}
            size="sm"
            onClick={() => retryIndexing.mutate(document.id)}
            disabled={retryIndexing.isPending}
          >
            <RotateCw />
          </IconButton>
        )}
      </div>
      {isFailed && document.index_error && (
        <p className="truncate text-danger" title={document.index_error}>
          {document.index_error}
        </p>
      )}
      {retryIndexing.error && (
        <p role="alert" className="truncate text-danger" title={retryIndexing.error.message}>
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
        <StatusDot status={status} />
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

function StatusDot({ status }: { status: IndexState }) {
  return <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", dotColors[status])} />;
}
