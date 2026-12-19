"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";

import { useAuthAction } from "../hooks/use-auth-action";
import { sendResetCode } from "../password-actions";
import { type ForgotPasswordInput, forgotPasswordSchema } from "../schemas";
import { AuthField } from "./auth-field";
import { AuthResultAlert } from "./auth-result-alert";
import { ResetCodeForm } from "./reset-code-form";

export function ForgotPasswordForm() {
  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const sendCode = useAuthAction(sendResetCode);
  let submitLabel = "Send code";
  if (sendCode.isPending) {
    submitLabel = "Sending…";
  }

  if (sendCode.result.codeSent) {
    return <ResetCodeForm email={form.getValues("email")} notice={sendCode.result.notice} />;
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(sendCode.run)} className="flex w-full flex-col gap-4">
      <AuthField
        id="forgot-password-email"
        label="Email"
        type="email"
        autoComplete="email"
        error={form.formState.errors.email?.message}
        registration={form.register("email")}
      />
      <AuthResultAlert result={sendCode.result} />
      <Button type="submit" variant="primary" size="lg" disabled={sendCode.isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
