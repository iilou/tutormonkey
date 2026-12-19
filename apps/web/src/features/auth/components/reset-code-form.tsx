"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";

import { useAuthAction } from "../hooks/use-auth-action";
import { resetPasswordWithCode } from "../password-actions";
import { type ResetWithCodeInput, resetWithCodeSchema } from "../schemas";
import { AuthField } from "./auth-field";
import { AuthResultAlert } from "./auth-result-alert";

export function ResetCodeForm({ email, notice }: { email: string; notice: string | undefined }) {
  const form = useForm<ResetWithCodeInput>({
    resolver: zodResolver(resetWithCodeSchema),
    defaultValues: { email, code: "", password: "", confirmPassword: "" },
  });
  const reset = useAuthAction(resetPasswordWithCode);
  const errors = form.formState.errors;
  let submitLabel = "Save password";
  if (reset.isPending) {
    submitLabel = "Saving…";
  }
  let result = reset.result;
  const hasOutcome = Boolean(result.error || result.notice);
  if (!hasOutcome) {
    result = { notice };
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(reset.run)} className="flex w-full flex-col gap-4">
      <AuthField
        id="reset-code"
        label="Code"
        autoComplete="one-time-code"
        error={errors.code?.message}
        registration={form.register("code")}
      />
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
      <AuthResultAlert result={result} />
      <Button type="submit" variant="primary" size="lg" disabled={reset.isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
