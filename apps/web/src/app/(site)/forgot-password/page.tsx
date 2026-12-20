import type { Metadata } from "next";

import { paths } from "@/config/paths";
import { AuthCard } from "@/features/auth/components/auth-card";
import { AuthLink } from "@/features/auth/components/auth-link";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";

export const metadata: Metadata = { title: "Reset password | TutorMonkey" };

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Reset password">
      <p className="text-center text-sm text-fg-secondary">Enter your account’s email and we’ll send you a code to set a new password.</p>
      <ForgotPasswordForm />
      <p className="text-center text-sm text-fg-muted">
        Remembered it? <AuthLink href={paths.signIn.getHref()}>Sign in</AuthLink>
      </p>
    </AuthCard>
  );
}
