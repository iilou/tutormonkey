import { Alert, AlertDescription } from "@/components/ui/alert";
import { RetryButton } from "@/components/ui/retry-button";
import { fetchDocumentMetadata } from "@/features/library/api";
import { ReaderHeader } from "@/features/reader-workspace/reader-header";
import { ReaderWorkspace } from "@/features/reader-workspace/reader-workspace";
import { ApiError } from "@/lib/api/http";
import { requireSession } from "@/lib/auth";

export default async function ReaderPage({ params }: PageProps<"/dashboard/documents/[documentId]">) {
  const { accessToken } = await requireSession();
  const { documentId } = await params;
  let document;
  let message = "Couldn’t load this document.";
  let canRetry = true;
  try {
    document = await fetchDocumentMetadata(documentId, accessToken);
    if (document.upload_status !== "available") {
      message = "This document isn’t available to read yet.";
      canRetry = false;
    }
  } catch (error) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) {
      message = "Document not found.";
      canRetry = false;
    }
  }

  if (document?.upload_status === "available") {
    return <ReaderWorkspace key={document.id} document={document} />;
  }

  return (
    <>
      <ReaderHeader title={document?.title ?? "Document"} fileType={document?.file_type} />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-xl px-4 py-6">
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
          {canRetry && <RetryButton />}
        </Alert>
      </main>
    </>
  );
}
