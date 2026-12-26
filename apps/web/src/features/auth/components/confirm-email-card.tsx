"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";

import { confirmEmail, resendConfirmationCode } from "../email-actions";
import { useAuthAction } from "../hooks/use-auth-action";
import { type ConfirmEmailInput, confirmEmailSchema } from "../schemas";
import { AuthCard } from "./auth-card";
import { AuthResultAlert } from "./auth-result-alert";

export function ConfirmEmailCard({ email, notice }: { email: string; notice: string | undefined }) {
  const { register, handleSubmit, setFocus, formState } = useForm<ConfirmEmailInput>({
    resolver: zodResolver(confirmEmailSchema),
    defaultValues: { email, code: "" },
  });
  const confirm = useAuthAction(confirmEmail);
  const resend = useAuthAction(resendConfirmationCode);
  const [lastAction, setLastAction] = useState<"confirm" | "resend" | null>(null);
  const isPending = confirm.isPending || resend.isPending;

  useEffect(() => setFocus("code"), [setFocus]);

  let submitLabel = "Confirm email";
  if (confirm.isPending) {
    submitLabel = "Confirming…";
  }
  let resendLabel = "Send a new code";
  if (resend.isPending) {
    resendLabel = "Sending…";
  }
  let result = { notice };
  if (lastAction === "confirm") {
    result = { notice: undefined, ...confirm.result };
  }
  if (lastAction === "resend") {
    result = { notice: undefined, ...resend.result };
  }

  function submit(values: ConfirmEmailInput) {
    setLastAction("confirm");
    confirm.run(values);
  }

  function sendNewCode() {
    setLastAction("resend");
    resend.run({ email });
  }

  return (
    <AuthCard title="Confirm your email">
      <p className="text-center text-sm wrap-anywhere text-fg-secondary">Enter the 6-digit code sent to {email}.</p>
      <form noValidate onSubmit={handleSubmit(submit)} className="flex w-full flex-col gap-4">
        <FormField
          id="confirm-email-code"
          label="Code"
          autoComplete="one-time-code"
          error={formState.errors.code?.message}
          {...register("code")}
        />
        <AuthResultAlert result={result} />
        <Button type="submit" variant="primary" size="lg" disabled={isPending} className="w-full">
          {submitLabel}
        </Button>
      </form>
      <p className="text-center text-sm text-fg-muted">
        No code?{" "}
        <Button type="button" variant="link" disabled={isPending} onClick={sendNewCode}>
          {resendLabel}
        </Button>
      </p>
    </AuthCard>
  );
}
