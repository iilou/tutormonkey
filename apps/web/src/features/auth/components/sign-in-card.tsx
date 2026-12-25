"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { paths } from "@/config/paths";

import { useAuthAction } from "../hooks/use-auth-action";
import { signInWithPassword } from "../password-actions";
import { AuthCard } from "./auth-card";
import { AuthDivider } from "./auth-divider";
import { AuthLink } from "./auth-link";
import { ConfirmEmailCard } from "./confirm-email-card";
import { GoogleSignInButton } from "./google-sign-in-button";
import { SignInForm } from "./sign-in-form";

export function SignInCard({ errorMessage }: { errorMessage: string | undefined }) {
  const signIn = useAuthAction(signInWithPassword);
  const { emailToConfirm, notice } = signIn.result;

  if (emailToConfirm) {
    return <ConfirmEmailCard email={emailToConfirm} notice={notice} />;
  }

  return (
    <AuthCard title="Sign in to TutorMonkey">
      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      <GoogleSignInButton />
      <AuthDivider />
      <SignInForm signIn={signIn} />
      <p className="text-center text-sm text-fg-muted">
        Don’t have an account? <AuthLink href={paths.signUp.getHref()}>Sign up</AuthLink>
      </p>
    </AuthCard>
  );
}
