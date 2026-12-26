"use server";

import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import type { authClient } from "@/lib/auth-client";
import { neonAuth } from "@/lib/neon-auth";

import { describeCodeError, TOO_MANY_ATTEMPTS } from "./password-errors";
import { type AuthResult, confirmEmailSchema, forgotPasswordSchema } from "./schemas";

const emailOtp = neonAuth.emailOtp as (typeof authClient)["emailOtp"];

export async function confirmEmail(input: unknown): Promise<AuthResult> {
  const parsed = confirmEmailSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter the 6-digit code from the email." };
  }

  const { data, error } = await emailOtp.verifyEmail({ email: parsed.data.email, otp: parsed.data.code });
  if (error) {
    return { error: describeCodeError(error) ?? "Couldn’t confirm your email. Try again." };
  }
  if (!data.token) {
    redirect(paths.signIn.getHref());
  }
  redirect(paths.library.getHref());
}

export async function resendConfirmationCode(input: unknown): Promise<AuthResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email." };
  }

  const { error } = await emailOtp.sendVerificationOtp({ email: parsed.data.email, type: "email-verification" });
  if (error?.status === 429) {
    return { error: TOO_MANY_ATTEMPTS };
  }
  if (error) {
    return { error: "Couldn’t send a new code. Try again." };
  }
  return { notice: "A new code is on its way." };
}
