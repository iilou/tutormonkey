import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { signInWithGoogle } from "@/features/auth/actions";
import { AuthSubmitButton } from "@/features/auth/auth-submit-button";
import { getVerifiedSession } from "@/lib/auth";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const metadata: Metadata = { title: "Sign in | TutorMonkey" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await getVerifiedSession()) {
    redirect("/dashboard");
  }

  const configured = getSupabaseConfig() !== null;
  const { error } = await searchParams;
  let feedback: string | undefined;
  if (!configured) {
    feedback = "Google sign-in is unavailable.";
  } else if (error === "oauth" || error === "unavailable") {
    feedback = "Google sign-in didn’t finish. Try again.";
  } else if (error === "sign-out") {
    feedback = "You’re signed out here. The previous session couldn’t be revoked.";
  }

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      {feedback && (
        <Alert variant="destructive">
          <AlertDescription>{feedback}</AlertDescription>
        </Alert>
      )}
      {configured && (
        <form action={signInWithGoogle}>
          <AuthSubmitButton label="Continue with Google" pendingLabel="Connecting…" />
        </form>
      )}
    </div>
  );
}
