"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";

import { useAuthAction } from "../hooks/use-auth-action";
import { signUpWithPassword } from "../password-actions";
import { type SignUpInput, signUpSchema } from "../schemas";
import { AuthField } from "./auth-field";
import { AuthResultAlert } from "./auth-result-alert";

export function SignUpForm() {
  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { username: "", email: "", password: "", confirmPassword: "" },
  });
  const signUp = useAuthAction(signUpWithPassword);
  const errors = form.formState.errors;
  const usernameError = errors.username?.message ?? signUp.result.usernameError;
  let submitLabel = "Create account";
  if (signUp.isPending) {
    submitLabel = "Creating account…";
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(signUp.run)} className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-4">
        <AuthField
          id="sign-up-username"
          label="Username"
          autoComplete="username"
          error={usernameError}
          registration={form.register("username")}
        />
        <AuthField
          id="sign-up-email"
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          registration={form.register("email")}
        />
        <AuthField
          id="sign-up-password"
          label="Password"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          registration={form.register("password")}
        />
        <AuthField
          id="sign-up-confirm-password"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          registration={form.register("confirmPassword")}
        />
      </div>
      <AuthResultAlert result={signUp.result} />
      <Button type="submit" variant="primary" size="lg" disabled={signUp.isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
