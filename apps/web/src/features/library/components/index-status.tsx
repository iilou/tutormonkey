"use client";

import { Check, CircleAlert, Clock, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { chipStyles } from "@/components/ui/chip";
import type { DocumentMetadata } from "@/types/api";

import { useRetryIndexing } from "../api/retry-indexing";

type IndexState = NonNullable<DocumentMetadata["index_status"]>;

const labels: Record<IndexState, string> = {
  queued: "queued",
  processing: "indexing",
  ready: "indexed",
  failed: "index failed",
};

const icons: Record<IndexState, ReactNode> = {
  queued: <Clock aria-hidden="true" />,
  processing: <LoaderCircle aria-hidden="true" />,
  ready: <Check aria-hidden="true" />,
  failed: <CircleAlert aria-hidden="true" />,
};

const iconColors: Record<IndexState, string> = {
  queued: "",
  processing: "",
  ready: "[&>svg]:text-success",
  failed: "[&>svg]:text-danger",
};

export function IndexStatus({ document }: { document: DocumentMetadata }) {
  const retryIndexing = useRetryIndexing();
  const status = document.index_status;
  if (!status) {
    return null;
  }

  const isFailed = status === "failed";
  let tone: "label" | "danger" = "label";
  if (isFailed) {
    tone = "danger";
  }
  let retryLabel = "retry indexing";
  if (retryIndexing.isPending) {
    retryLabel = "retrying…";
  }

  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 text-xs text-fg-muted">
      <span role="status" title={document.index_error ?? undefined} className={chipStyles({ tone, size: "xs", className: iconColors[status] })}>
        {icons[status]}
        {labels[status]}
      </span>
      {isFailed && document.index_error && (
        <p className="sr-only mt-0 max-w-64 truncate text-danger lg:not-sr-only">{document.index_error}</p>
      )}
      {isFailed && (
        <Button
          variant="ghost"
          size="sm"
          isMono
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
