"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/form-error";
import { Input, Label } from "@/components/ui/input";
import { paths } from "@/config/paths";

import { carryEmail } from "../carried-email";
import { type ForgotPasswordInput, forgotPasswordSchema } from "../schemas";

export function StartSignUpForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { register, handleSubmit, formState } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const error = formState.errors.email?.message;
  let describedBy: string | undefined;
  if (error) {
    describedBy = "start-sign-up-email-error";
  }

  function openSignUp({ email }: ForgotPasswordInput) {
    carryEmail(email);
    startTransition(() => router.push(paths.signUp.getHref()));
  }

  return (
    <form noValidate method="post" onSubmit={handleSubmit(openSignUp)} className="flex w-full flex-col gap-3">
      <Label htmlFor="start-sign-up-email" className="sr-only">
        Email
      </Label>
      <Input
        id="start-sign-up-email"
        type="email"
        autoComplete="email"
        placeholder="Email"
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        className="h-13 rounded-full bg-surface-elevated px-5.5 text-base"
        {...register("email")}
      />
      <FieldError id="start-sign-up-email-error" message={error} />
      <Button type="submit" size="2xl" disabled={isPending} className="text-fg">
        Create account
      </Button>
    </form>
  );
}
