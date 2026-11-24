import type { Metadata } from "next";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { signOut } from "@/features/auth/actions";
import { AuthSubmitButton } from "@/features/auth/auth-submit-button";
import { fetchDocuments } from "@/features/library/api";
import { DocumentList } from "@/features/library/document-list";
import { UploadForm } from "@/features/library/upload-form";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Library | TutorMonkey",
};

export default async function DashboardPage() {
  const { accessToken } = await requireSession();
  const documents = await fetchDocuments(accessToken).catch(() => null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
        <form action={signOut}>
          <AuthSubmitButton label="Sign out" pendingLabel="Signing out…" />
        </form>
      </div>
      {documents ? (
        <>
          <UploadForm />
          <DocumentList documents={documents} />
        </>
      ) : (
        <Alert variant="destructive">
          <AlertDescription>Couldn’t load your library. Refresh the page to try again.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
