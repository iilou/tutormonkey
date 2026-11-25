import Link from "next/link";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { RetryButton } from "@/components/ui/retry-button";
import { fetchDocumentMetadata } from "@/features/library/api";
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

  return (
    <section className="min-w-0 space-y-4">
      <Link href="/dashboard" className="underline underline-offset-4">Back to library</Link>
      <h1 className="wrap-anywhere text-2xl font-semibold">{document?.title ?? "Document"}</h1>
      {document?.upload_status === "available" ? (
        <ReaderWorkspace key={document.id} document={document} />
      ) : (
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
          {canRetry && <RetryButton />}
        </Alert>
      )}
    </section>
  );
}
