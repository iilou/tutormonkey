import type { Metadata } from "next";

import { paths } from "@/config/paths";
import { AuthLink } from "@/features/auth/components/auth-link";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";

export const metadata: Metadata = { title: "Reset password | TutorMonkey" };

export default function ForgotPasswordPage() {
  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <h1 className="text-2xl tracking-[-0.02em]">Reset password</h1>
      <p className="text-sm text-fg-secondary">Enter your account’s email and we’ll send you a code to set a new password.</p>
      <ForgotPasswordForm />
      <p className="text-sm text-fg-muted">
        Remembered it? <AuthLink href={paths.signIn.getHref()}>Sign in</AuthLink>
      </p>
    </div>
  );
}
