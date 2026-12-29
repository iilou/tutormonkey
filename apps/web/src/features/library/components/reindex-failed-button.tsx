"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";

import { useRetryIndexing } from "../api/retry-indexing";

export function ReindexFailedButton({ documents }: { documents: DocumentMetadata[] }) {
  const [busyCount, setBusyCount] = useState<number | null>(null);
  const retryIndexing = useRetryIndexing();
  const failedDocuments = documents.filter((document) => document.index_status === "failed");

  async function reindexAll() {
    setBusyCount(failedDocuments.length);
    for (const document of failedDocuments) {
      await retryIndexing.mutateAsync(document.id).catch(() => null);
    }
    setBusyCount(null);
  }

  const count = busyCount ?? failedDocuments.length;
  if (count === 0) {
    return null;
  }

  return (
    <Button size="lg" disabled={busyCount !== null} onClick={reindexAll}>
      <RefreshCw />
      Reindex {count} failed
    </Button>
  );
}
