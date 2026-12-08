"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { useDocument } from "@/features/library/api/get-document";
import { ApiError } from "@/lib/api-client";
import type { DocumentLocation, DocumentMetadata } from "@/types/api";

import { DocumentWorkspace } from "./document-workspace";
import { ReaderHeader } from "./reader-header";

type ReaderWorkspaceProps = {
  documentId: string;
  initialLocation: DocumentLocation | null;
  initialConversationId?: string | null;
};

export function ReaderWorkspace({ documentId, initialLocation, initialConversationId = null }: ReaderWorkspaceProps) {
  const documentQuery = useDocument({ documentId });

  if (documentQuery.isPending) {
    return (
      <>
        <ReaderHeader title="Document" />
        <main id="main-content" tabIndex={-1} className="px-4 py-6 text-sm text-fg-muted">
          <p role="status">Loading document…</p>
        </main>
      </>
    );
  }

  const document = documentQuery.data;
  if (!document || document.upload_status !== "available") {
    return (
      <>
        <ReaderHeader title={document?.display_name ?? "Document"} fileType={document?.file_type} />
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-xl px-4 py-6">
          <Alert variant="destructive">
            <AlertDescription>{unavailableMessage(document, documentQuery.error)}</AlertDescription>
          </Alert>
        </main>
      </>
    );
  }

  return (
    <DocumentWorkspace
      document={document}
      initialLocation={initialLocation}
      initialConversationId={initialConversationId}
    />
  );
}

function unavailableMessage(document: DocumentMetadata | undefined, error: Error | null) {
  if (error instanceof ApiError && error.status === 404) {
    return "Document not found.";
  }
  if (error) {
    return "Couldn’t load this document. Refresh to try again.";
  }
  if (document && document.upload_status !== "available") {
    return "This document isn’t available to read yet.";
  }
  return "Document not found.";
}
