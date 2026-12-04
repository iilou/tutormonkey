import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import { signInWithGoogle } from "@/features/auth/actions";
import { AuthDivider } from "@/features/auth/components/auth-divider";
import { AuthLink } from "@/features/auth/components/auth-link";
import { AuthSubmitButton } from "@/features/auth/components/auth-submit-button";
import { SignUpForm } from "@/features/auth/components/sign-up-form";
import { getSignedInUserId } from "@/lib/auth";

export const metadata: Metadata = { title: "Create account | TutorMonkey" };

export default async function SignUpPage() {
  if (await getSignedInUserId()) {
    redirect(paths.library.getHref());
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <h1 className="text-2xl tracking-[-0.02em]">Create account</h1>
      <SignUpForm />
      <AuthDivider />
      <form action={signInWithGoogle}>
        <AuthSubmitButton label="Continue with Google" pendingLabel="Connecting…" variant="outline" />
      </form>
      <p className="text-sm text-fg-muted">
        Already have an account? <AuthLink href={paths.signIn.getHref()}>Sign in</AuthLink>
      </p>
    </div>
  );
}
