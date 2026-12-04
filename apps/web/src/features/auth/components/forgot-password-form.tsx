"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";

import { useAuthAction } from "../hooks/use-auth-action";
import { sendPasswordReset } from "../password-actions";
import { type ForgotPasswordInput, forgotPasswordSchema } from "../schemas";
import { AuthField } from "./auth-field";
import { AuthResultAlert } from "./auth-result-alert";

export function ForgotPasswordForm() {
  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const sendReset = useAuthAction(sendPasswordReset);
  let submitLabel = "Send reset link";
  if (sendReset.isPending) {
    submitLabel = "Sending…";
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(sendReset.run)} className="flex w-full flex-col gap-4">
      <AuthField
        id="forgot-password-email"
        label="Email"
        type="email"
        autoComplete="email"
        error={form.formState.errors.email?.message}
        registration={form.register("email")}
      />
      <AuthResultAlert result={sendReset.result} />
      <Button type="submit" variant="primary" disabled={sendReset.isPending} className="self-start">
        {submitLabel}
      </Button>
    </form>
  );
}
