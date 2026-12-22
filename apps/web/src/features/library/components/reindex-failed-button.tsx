"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { DocumentMetadata } from "@/types/api";

import { useRetryIndexing } from "../api/retry-indexing";

export function ReindexFailedButton({ documents }: { documents: DocumentMetadata[] }) {
  const [isBusy, setIsBusy] = useState(false);
  const retryIndexing = useRetryIndexing();
  const failedDocuments = documents.filter((document) => document.index_status === "failed");

  async function reindexAll() {
    setIsBusy(true);
    try {
      for (const document of failedDocuments) {
        await retryIndexing.mutateAsync(document.id);
      }
    } catch {
      return;
    } finally {
      setIsBusy(false);
    }
  }

  if (failedDocuments.length === 0 && !isBusy) {
    return null;
  }

  return (
    <>
      <Button variant="pill" size="lg" disabled={isBusy} onClick={reindexAll}>
        <RefreshCw />
        Reindex {failedDocuments.length} failed
      </Button>
      {retryIndexing.error && (
        <p role="alert" className="text-xs text-danger">
          {retryIndexing.error.message}
        </p>
      )}
    </>
  );
}
