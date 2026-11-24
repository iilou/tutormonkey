import type { Metadata } from "next";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { RetryButton } from "@/components/ui/retry-button";
import { signOut } from "@/features/auth/actions";
import { AuthSubmitButton } from "@/features/auth/auth-submit-button";
import { fetchDeletions, fetchDocuments } from "@/features/library/api";
import { DocumentList } from "@/features/library/document-list";
import { UploadForm } from "@/features/library/upload-form";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Library | TutorMonkey",
};

export default async function DashboardPage() {
  const { accessToken } = await requireSession();
  const [documents, deletions] = await Promise.allSettled([
    fetchDocuments(accessToken), fetchDeletions(accessToken),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
        <form action={signOut}>
          <AuthSubmitButton label="Sign out" pendingLabel="Signing out…" />
        </form>
      </div>
      {documents.status === "fulfilled" ? (
        <>
          <UploadForm />
          <DocumentList
            documents={documents.value}
            deletions={deletions.status === "fulfilled" ? deletions.value : []}
          />
        </>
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
