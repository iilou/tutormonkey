"use client";

import { useState, useTransition } from "react";

import { retryDocumentIndexAction } from "./actions";
import { isIndexing } from "./index-status";
import type { DocumentIndexStatus } from "./types";

const labels = {
  pending: "Indexing queued",
  processing: "Indexing in progress",
  ready: "Index ready",
  failed: "Indexing failed",
};

const failureDetails: Record<string, string> = {
  no_extractable_text: "No extractable text. Use a text file or a PDF with selectable text.",
  encrypted_pdf: "Use an unlocked PDF.",
  extraction_limit: "This file exceeds the indexing limits.",
  file_size_limit: "This file exceeds the indexing size limit.",
  pdf_extraction_failed: "Couldn’t extract text from this PDF.",
  stored_file_unavailable: "Couldn’t read the stored file.",
  embedding_budget_exceeded: "The daily indexing budget is exhausted. Retry after it resets.",
};

export function IndexStatus({ documentId, state, onRetry }: {
  documentId: string;
  state: DocumentIndexStatus;
  onRetry: (state: DocumentIndexStatus) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const detail = state.status === "failed" && state.error_code ? failureDetails[state.error_code] : undefined;

  function retry() {
    if (state.version === null) return;
    const version = state.version;
    setError(undefined);
    startTransition(async () => {
      const result = await retryDocumentIndexAction(documentId, version).catch(() => null);
      if (result?.ok) onRetry(result.data);
      else setError(result?.error ?? "Couldn’t retry indexing. Try again.");
    });
  }

  return (
    <div className="min-w-0 text-xs text-muted-foreground">
      <div role="status">
        <span className={state.status === "failed" ? "font-medium text-destructive" : undefined}>
          {labels[state.status]}
        </span>
        {state.active && (isIndexing(state) || state.status === "failed") && <span> · Previous index available</span>}
        {detail && <p>{detail}</p>}
      </div>
      {state.can_retry && (
        <button type="button" onClick={retry} disabled={pending} className="button mt-1 min-h-8 px-2 text-xs">
          {pending ? "Retrying…" : "Retry indexing"}
        </button>
      )}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  );
}
