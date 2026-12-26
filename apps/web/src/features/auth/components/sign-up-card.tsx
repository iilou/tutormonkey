"use client";

import { TextLink } from "@/components/ui/text-link";
import { paths } from "@/config/paths";

import { useAuthAction } from "../hooks/use-auth-action";
import { signUpWithPassword } from "../password-actions";
import { AuthCard } from "./auth-card";
import { AuthDivider } from "./auth-divider";
import { ConfirmEmailCard } from "./confirm-email-card";
import { GoogleSignInButton } from "./google-sign-in-button";
import { SignUpForm } from "./sign-up-form";

export function SignUpCard() {
  const signUp = useAuthAction(signUpWithPassword);
  const { emailToConfirm, notice } = signUp.result;

  if (emailToConfirm) {
    return <ConfirmEmailCard email={emailToConfirm} notice={notice} />;
  }

  return (
    <AuthCard title="Create your account">
      <GoogleSignInButton />
      <AuthDivider />
      <SignUpForm signUp={signUp} />
      <p className="text-center text-sm text-fg-muted">
        Already have an account? <TextLink href={paths.signIn.getHref()}>Sign in</TextLink>
      </p>
    </AuthCard>
  );
}
