"use client";

import { FormError } from "@/components/ui/form-error";
import { TextLink } from "@/components/ui/text-link";
import { paths } from "@/config/paths";

import { useAuthAction } from "../hooks/use-auth-action";
import { signInWithPassword } from "../password-actions";
import { AuthCard } from "./auth-card";
import { AuthDivider } from "./auth-divider";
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
      <FormError message={errorMessage} />
      <GoogleSignInButton />
      <AuthDivider />
      <SignInForm signIn={signIn} />
      <p className="text-center text-sm text-fg-muted">
        Don’t have an account? <TextLink href={paths.signUp.getHref()}>Sign up</TextLink>
      </p>
    </AuthCard>
  );
}
