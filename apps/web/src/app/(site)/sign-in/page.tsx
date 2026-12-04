import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { paths } from "@/config/paths";
import { signInWithGoogle } from "@/features/auth/actions";
import { AuthDivider } from "@/features/auth/components/auth-divider";
import { AuthLink } from "@/features/auth/components/auth-link";
import { AuthSubmitButton } from "@/features/auth/components/auth-submit-button";
import { SignInForm } from "@/features/auth/components/sign-in-form";
import { getSignedInUserId } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in | TutorMonkey" };

const errorMessages: Record<string, string> = {
  oauth: "Google sign-in didn’t finish. Try again.",
  link: "That sign-in didn’t finish. If you just confirmed your email, sign in below.",
};

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await getSignedInUserId()) {
    redirect(paths.library.getHref());
  }

  const { error } = await searchParams;
  let errorMessage: string | undefined;
  if (typeof error === "string") {
    errorMessage = errorMessages[error];
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <h1 className="text-2xl tracking-[-0.02em]">Sign in</h1>
      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      <SignInForm />
      <p className="text-sm text-fg-muted">
        <AuthLink href={paths.forgotPassword.getHref()}>Forgot password?</AuthLink>
      </p>
      <AuthDivider />
      <form action={signInWithGoogle}>
        <AuthSubmitButton label="Continue with Google" pendingLabel="Connecting…" variant="outline" />
      </form>
      <p className="text-sm text-fg-muted">
        No account yet? <AuthLink href={paths.signUp.getHref()}>Create one</AuthLink>
      </p>
    </div>
  );
}
