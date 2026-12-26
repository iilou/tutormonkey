"use client";

import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";

import { useRetryIndexing } from "../api/retry-indexing";
import { DocumentStatusPill } from "./document-status-pill";

export function IndexStatus({ document }: { document: DocumentMetadata }) {
  const retryIndexing = useRetryIndexing();
  const isFailed = document.index_status === "failed";

  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 text-xs empty:hidden">
      <DocumentStatusPill document={document} className="max-sm:px-1.5 max-sm:[&>span]:sr-only" />
      {isFailed && document.index_error && (
        <p className="sr-only mt-0 max-w-64 text-fg-secondary lg:not-sr-only">{document.index_error}</p>
      )}
      {isFailed && (
        <Button
          size="sm"
          disabled={retryIndexing.isPending}
          onClick={() => retryIndexing.mutate(document.id)}
          className="max-sm:aspect-square max-sm:px-0"
        >
          <RefreshCw />
          <span className="max-sm:sr-only">Reindex</span>
        </Button>
      )}
    </div>
  );
}
