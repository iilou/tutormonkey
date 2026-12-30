"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";

import { clearCarriedEmail, readCarriedEmail } from "../carried-email";
import type { AuthAction } from "../hooks/use-auth-action";
import { type SignUpInput, signUpSchema } from "../schemas";
import { AuthResultAlert } from "./auth-result-alert";

export function SignUpForm({ signUp }: { signUp: AuthAction<SignUpInput> }) {
  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { username: "", email: readCarriedEmail(), password: "", confirmPassword: "" },
  });
  const errors = form.formState.errors;
  useEffect(clearCarriedEmail, []);
  const usernameError = errors.username?.message ?? signUp.result.usernameError;
  let submitLabel = "Create account";
  if (signUp.isPending) {
    submitLabel = "Creating account…";
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(signUp.run)} className="flex w-full flex-col gap-5">
      <div className="flex flex-col gap-4">
        <FormField
          id="sign-up-username"
          label="Username"
          autoComplete="username"
          error={usernameError}
          {...form.register("username")}
        />
        <FormField
          id="sign-up-email"
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...form.register("email")}
        />
        <FormField
          id="sign-up-password"
          label="Password"
          type="password"
          autoComplete="new-password"
          error={errors.password?.message}
          {...form.register("password")}
        />
        <FormField
          id="sign-up-confirm-password"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...form.register("confirmPassword")}
        />
      </div>
      <AuthResultAlert result={signUp.result} />
      <Button type="submit" variant="primary" size="lg" disabled={signUp.isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
