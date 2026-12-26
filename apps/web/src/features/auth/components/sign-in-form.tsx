"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { TextLink } from "@/components/ui/text-link";
import { paths } from "@/config/paths";

import type { AuthAction } from "../hooks/use-auth-action";
import { type SignInInput, signInSchema } from "../schemas";
import { AuthResultAlert } from "./auth-result-alert";

export function SignInForm({ signIn }: { signIn: AuthAction<SignInInput> }) {
  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { identifier: "", password: "" },
  });
  const errors = form.formState.errors;
  let submitLabel = "Sign in";
  if (signIn.isPending) {
    submitLabel = "Signing in…";
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(signIn.run)} className="flex w-full flex-col gap-5">
      <div className="flex flex-col gap-4">
        <FormField
          id="sign-in-identifier"
          label="Username or email"
          autoComplete="username"
          error={errors.identifier?.message}
          {...form.register("identifier")}
        />
        <FormField
          id="sign-in-password"
          label="Password"
          labelAction={<TextLink href={paths.forgotPassword.getHref()}>Forgot password?</TextLink>}
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          {...form.register("password")}
        />
      </div>
      <AuthResultAlert result={signIn.result} />
      <Button type="submit" variant="primary" size="lg" disabled={signIn.isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
