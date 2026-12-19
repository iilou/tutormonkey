"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";

import { useAuthAction } from "../hooks/use-auth-action";
import { signInWithPassword } from "../password-actions";
import { type SignInInput, signInSchema } from "../schemas";
import { AuthField } from "./auth-field";
import { AuthResultAlert } from "./auth-result-alert";

export function SignInForm() {
  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { identifier: "", password: "" },
  });
  const signIn = useAuthAction(signInWithPassword);
  const errors = form.formState.errors;
  let submitLabel = "Sign in";
  if (signIn.isPending) {
    submitLabel = "Signing in…";
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(signIn.run)} className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-4">
        <AuthField
          id="sign-in-identifier"
          label="Username or email"
          autoComplete="username"
          error={errors.identifier?.message}
          registration={form.register("identifier")}
        />
        <AuthField
          id="sign-in-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          registration={form.register("password")}
        />
      </div>
      <AuthResultAlert result={signIn.result} />
      <Button type="submit" variant="primary" size="lg" disabled={signIn.isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
