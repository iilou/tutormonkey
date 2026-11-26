import type { Metadata } from "next";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { RetryButton } from "@/components/ui/retry-button";
import { fetchDeletions, fetchDocuments } from "@/features/library/api";
import { DocumentList } from "@/features/library/document-list";
import { UploadForm } from "@/features/library/upload-form";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Library | TutorMonkey" };

export default async function LibraryPage() {
  const { accessToken } = await requireSession();
  const [documents, deletions] = await Promise.allSettled([
    fetchDocuments(accessToken), fetchDeletions(accessToken),
  ]);

  return (
    <div className="space-y-8 lg:space-y-10">
      <header className="flex flex-wrap items-start justify-between gap-4 lg:min-h-21">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.5rem]">Your library</h1>
        {documents.status === "fulfilled" && <UploadForm />}
      </header>
      {documents.status === "fulfilled" ? (
        <DocumentList
          documents={documents.value}
          deletions={deletions.status === "fulfilled" ? deletions.value : []}
        />
      ) : (
        <Alert variant="destructive">
          <AlertDescription>Couldn’t load your library.</AlertDescription>
          <RetryButton />
        </Alert>
      )}
      {documents.status === "fulfilled" && deletions.status === "rejected" && (
        <Alert variant="destructive">
          <AlertDescription>Couldn’t check pending deletions.</AlertDescription>
          <RetryButton />
        </Alert>
      )}
    </div>
  );
}
