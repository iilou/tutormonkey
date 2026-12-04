"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";

import { useAuthAction } from "../hooks/use-auth-action";
import { updatePassword } from "../password-actions";
import { type ResetPasswordInput, resetPasswordSchema } from "../schemas";
import { AuthField } from "./auth-field";
import { AuthResultAlert } from "./auth-result-alert";

export function ResetPasswordForm() {
  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });
  const update = useAuthAction(updatePassword);
  const errors = form.formState.errors;
  let submitLabel = "Save password";
  if (update.isPending) {
    submitLabel = "Saving…";
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(update.run)} className="flex w-full flex-col gap-4">
      <AuthField
        id="reset-password"
        label="New password"
        type="password"
        autoComplete="new-password"
        error={errors.password?.message}
        registration={form.register("password")}
      />
      <AuthField
        id="reset-confirm-password"
        label="Confirm new password"
        type="password"
        autoComplete="new-password"
        error={errors.confirmPassword?.message}
        registration={form.register("confirmPassword")}
      />
      <AuthResultAlert result={update.result} />
      <Button type="submit" variant="primary" disabled={update.isPending} className="self-start">
        {submitLabel}
      </Button>
    </form>
  );
}
