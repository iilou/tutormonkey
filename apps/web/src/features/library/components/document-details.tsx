import { BookOpen, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

import { Button, ButtonLink } from "@/components/ui/button";
import { paths } from "@/config/paths";
import type { DocumentMetadata } from "@/types/api";

import { useCompleteUpload } from "../api/complete-upload";
import { isIndexing } from "../api/get-documents";
import { useRetryIndexing } from "../api/retry-indexing";

type DocumentDetailsProps = {
  document: DocumentMetadata;
  contents: ReactNode;
  removeAction: ReactNode;
};

export function DocumentDetails({ document, contents, removeAction }: DocumentDetailsProps) {
  const retryIndexing = useRetryIndexing();
  const completeUpload = useCompleteUpload();
  const isBusy = retryIndexing.isPending || isIndexing(document);
  const isAvailable = document.upload_status === "available";
  const note = describeMissingContents(document);
  const error = retryIndexing.error ?? completeUpload.error;

  return (
    <div className="flex min-h-0 animate-fade-in flex-col gap-4 overflow-hidden p-0.5">
      {note && <p className="max-w-sm leading-relaxed text-fg-muted">{note}</p>}
      {!note && contents}
      <div className="mt-auto flex flex-wrap items-center gap-2">
        {isAvailable && (
          <>
            <ButtonLink href={paths.document.getHref(document.id)} prefetch={false} variant="primary" size="md">
              <BookOpen />
              Open
            </ButtonLink>
            <Button variant="pill" size="md" disabled={isBusy} onClick={() => retryIndexing.mutate(document.id)}>
              <RefreshCw />
              Reindex
            </Button>
          </>
        )}
        {document.upload_status === "pending" && (
          <Button
            variant="pill"
            size="md"
            disabled={completeUpload.isPending}
            onClick={() => completeUpload.mutate(document.id)}
          >
            <RefreshCw />
            Check upload
          </Button>
        )}
        <div className="ml-auto">{removeAction}</div>
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error.message}
        </p>
      )}
    </div>
  );
}

function describeMissingContents(document: DocumentMetadata) {
  if (document.upload_status === "pending") {
    return "This upload hasn’t finished.";
  }
  if (document.upload_status === "failed") {
    return "This upload failed. Delete it and upload the file again.";
  }
  if (isIndexing(document)) {
    return "Contents will appear here once indexing finishes.";
  }
  if (document.index_status === "failed") {
    return document.index_error ?? "Reindex to try again. If it fails twice, upload a fresh copy.";
  }
  return null;
}
