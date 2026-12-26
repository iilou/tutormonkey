"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { LoadError } from "@/components/ui/load-error";
import { useDocument } from "@/features/library/api/get-document";
import { ApiError } from "@/lib/api-client";
import type { DocumentLocation, DocumentMetadata } from "@/types/api";

import { DocumentWorkspace } from "./document-workspace";
import { ReaderHeader } from "./reader-header";
import { WorkspaceLoading } from "./workspace-loading";

type ReaderWorkspaceProps = {
  documentId: string;
  initialLocation: DocumentLocation | null;
  initialConversationId?: string | null;
  initialChatCourseId?: string | null;
};

export function ReaderWorkspace({
  documentId,
  initialLocation,
  initialConversationId = null,
  initialChatCourseId = null,
}: ReaderWorkspaceProps) {
  const documentQuery = useDocument({ documentId });

  if (documentQuery.isPending) {
    return <WorkspaceLoading documentId={documentId} />;
  }

  const document = documentQuery.data;
  if (!document || document.upload_status !== "available") {
    const isMissing = documentQuery.error instanceof ApiError && documentQuery.error.status === 404;
    const hasLoadFailed = documentQuery.isError && !isMissing;
    return (
      <>
        <ReaderHeader title={document?.display_name ?? "Document"} fileType={document?.file_type} />
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-xl px-4 py-6">
          {hasLoadFailed && <LoadError message="Couldn’t load this document." onRetry={documentQuery.refetch} />}
          {!hasLoadFailed && (
            <Alert variant="destructive">
              <AlertDescription>{unavailableMessage(document)}</AlertDescription>
            </Alert>
          )}
        </main>
      </>
    );
  }

  return (
    <DocumentWorkspace
      document={document}
      initialLocation={initialLocation}
      initialConversationId={initialConversationId}
      initialChatCourseId={initialChatCourseId}
    />
  );
}

function unavailableMessage(document: DocumentMetadata | undefined) {
  if (document) {
    return "This document isn’t available to read yet.";
  }
  return "Document not found.";
}
