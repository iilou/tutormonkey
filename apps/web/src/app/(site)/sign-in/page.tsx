import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { paths } from "@/config/paths";
import { signInWithGoogle } from "@/features/auth/actions";
import { AuthSubmitButton } from "@/features/auth/components/auth-submit-button";
import { getSignedInUserId } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in | TutorMonkey" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await getSignedInUserId()) {
    redirect(paths.library.getHref());
  }

  const { error } = await searchParams;

  return (
    <div className="flex max-w-xl flex-col items-start gap-6">
      <h1 className="text-2xl tracking-[-0.02em]">Sign in</h1>
      {error === "oauth" && (
        <Alert variant="destructive">
          <AlertDescription>Google sign-in didn’t finish. Try again.</AlertDescription>
        </Alert>
      )}
      <form action={signInWithGoogle}>
        <AuthSubmitButton label="Continue with Google" pendingLabel="Connecting…" />
      </form>
    </div>
  );
}
