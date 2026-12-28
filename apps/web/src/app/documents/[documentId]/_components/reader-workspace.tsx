"use client";

import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { paths } from "@/config/paths";
import { useDocument } from "@/features/library/api/get-document";
import { ApiError } from "@/lib/api-client";
import type { DocumentLocation, DocumentMetadata } from "@/types/api";

import { DocumentWorkspace } from "./document-workspace";
import { ReaderHeader } from "./reader-header";
import { ReaderPositionProvider } from "./reader-position";
import { usePrefetchWorkspace } from "./use-prefetch-workspace";
import { WorkspaceLoading } from "./workspace-loading";

type ReaderWorkspaceProps = {
  documentId: string;
  initialLocation: DocumentLocation | null;
  initialConversationId?: string | null;
  opensChat?: boolean;
};

export function ReaderWorkspace({
  documentId,
  initialLocation,
  initialConversationId = null,
  opensChat = false,
}: ReaderWorkspaceProps) {
  const documentQuery = useDocument({ documentId });
  usePrefetchWorkspace(documentId, opensChat || initialConversationId !== null);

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
            <EmptyState {...describeUnavailable(document)}>
              <ButtonLink href={paths.library.getHref()} prefetch={false} variant="primary">
                Back to library
              </ButtonLink>
            </EmptyState>
          )}
        </main>
      </>
    );
  }

  return (
    <ReaderPositionProvider documentId={document.id}>
      <DocumentWorkspace
        document={document}
        initialLocation={initialLocation}
        initialConversationId={initialConversationId}
        opensChat={opensChat}
      />
    </ReaderPositionProvider>
  );
}

function describeUnavailable(document: DocumentMetadata | undefined) {
  if (document) {
    return { title: "This document isn’t ready to read", message: "Its upload didn’t finish. Check it in your library." };
  }
  return { title: "Document not found", message: "It may have been deleted, or the link is wrong." };
}
