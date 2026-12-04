import type { Metadata } from "next";

import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";
import { requireSignedIn } from "@/lib/auth";

export const metadata: Metadata = { title: "Set new password | TutorMonkey" };

export default async function ResetPasswordPage() {
  await requireSignedIn();

  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <h1 className="text-2xl tracking-[-0.02em]">Set a new password</h1>
      <ResetPasswordForm />
    </div>
  );
}
