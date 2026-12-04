import type { Metadata } from "next";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { paths } from "@/config/paths";
import { AuthLink } from "@/features/auth/components/auth-link";
import { ForgotPasswordForm } from "@/features/auth/components/forgot-password-form";

export const metadata: Metadata = { title: "Reset password | TutorMonkey" };

export default async function ForgotPasswordPage({ searchParams }: PageProps<"/forgot-password">) {
  const { error } = await searchParams;
  const isLinkExpired = error === "expired";

  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <h1 className="text-2xl tracking-[-0.02em]">Reset password</h1>
      {isLinkExpired && (
        <Alert variant="destructive">
          <AlertDescription>That reset link has expired or was opened in another browser. Request a new one.</AlertDescription>
        </Alert>
      )}
      <p className="text-sm text-fg-secondary">Enter your account’s email and we’ll send you a link to set a new password.</p>
      <ForgotPasswordForm />
      <p className="text-sm text-fg-muted">
        Remembered it? <AuthLink href={paths.signIn.getHref()}>Sign in</AuthLink>
      </p>
    </div>
  );
}
