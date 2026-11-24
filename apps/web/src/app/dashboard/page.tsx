import type { Metadata } from "next";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { signOut } from "@/features/auth/actions";
import { verifyApiSession } from "@/features/auth/api";
import { AuthSubmitButton } from "@/features/auth/auth-submit-button";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Library | TutorMonkey",
};

export default async function DashboardPage() {
  const { accessToken, userId } = await requireSession();
  const apiVerified = await verifyApiSession(accessToken, userId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Library</h1>
        <form action={signOut}>
          <AuthSubmitButton label="Sign out" pendingLabel="Signing out…" />
        </form>
      </div>
      {apiVerified ? (
        <p className="text-muted-foreground">Document uploads aren’t available yet.</p>
      ) : (
        <Alert variant="destructive">
          <AlertDescription>Couldn’t verify your session with the library service.</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
