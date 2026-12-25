"use server";

import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import type { authClient } from "@/lib/auth-client";
import { neonAuth } from "@/lib/neon-auth";

import { createProfile, findEmail, isEmailTaken, isUsernameTaken } from "./accounts";
import { type AuthApiError, describeCodeError, describePasswordError, TOO_MANY_ATTEMPTS } from "./password-errors";
import { type AuthResult, forgotPasswordSchema, resetWithCodeSchema, signInSchema, signUpSchema } from "./schemas";

const emailOtp = neonAuth.emailOtp as (typeof authClient)["emailOtp"];
const WRONG_CREDENTIALS = "Wrong username, email or password.";
const UNAVAILABLE = "Sign-in is unavailable right now. Try again.";
const EMAIL_TAKEN = "An account with that email already exists. Sign in or reset your password.";

export async function signInWithPassword(input: unknown): Promise<AuthResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return { error: WRONG_CREDENTIALS };
  }

  let email: string | null;
  try {
    email = await findEmail(parsed.data.identifier);
  } catch {
    return { error: UNAVAILABLE };
  }
  if (!email) {
    return { error: WRONG_CREDENTIALS };
  }

  const { error } = await neonAuth.signIn.email({ email, password: parsed.data.password });
  if (error?.code === "email_not_confirmed") {
    return { notice: "Confirm your email first. The code is in your inbox.", emailToConfirm: email };
  }
  if (error) {
    return { error: describeSignInError(error) };
  }
  redirect(paths.library.getHref());
}

export async function signUpWithPassword(input: unknown): Promise<AuthResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form and try again." };
  }
  const { username, email, password } = parsed.data;

  let usernameTaken: boolean;
  let emailTaken: boolean;
  try {
    [usernameTaken, emailTaken] = await Promise.all([isUsernameTaken(username), isEmailTaken(email)]);
  } catch {
    return { error: UNAVAILABLE };
  }
  if (usernameTaken) {
    return { usernameError: "That username is taken." };
  }
  if (emailTaken) {
    return { error: EMAIL_TAKEN };
  }

  const { data, error } = await neonAuth.signUp.email({ email, password, name: username });
  if (error) {
    return { error: describeSignUpError(error) };
  }
  await createProfile(data.user.id, username);
  if (!data.token) {
    return { emailToConfirm: email };
  }
  redirect(paths.library.getHref());
}

export async function sendResetCode(input: unknown): Promise<AuthResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email." };
  }

  const { error } = await emailOtp.sendVerificationOtp({
    email: parsed.data.email,
    type: "forget-password",
  });
  if (error?.status === 429) {
    return { error: TOO_MANY_ATTEMPTS };
  }
  return { notice: "If an account uses that email, a 6-digit code is on its way.", codeSent: true };
}

export async function resetPasswordWithCode(input: unknown): Promise<AuthResult> {
  const parsed = resetWithCodeSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form and try again." };
  }
  const { email, code, password } = parsed.data;

  const reset = await emailOtp.resetPassword({ email, otp: code, password });
  if (reset.error) {
    return { error: describeCodeError(reset.error) ?? describePasswordError(reset.error) };
  }
  const signIn = await neonAuth.signIn.email({ email, password });
  if (signIn.error) {
    redirect(paths.signIn.getHref());
  }
  redirect(paths.library.getHref());
}

function describeSignInError(error: AuthApiError) {
  if (error.status === 429) {
    return TOO_MANY_ATTEMPTS;
  }
  if (error.code === "invalid_credentials") {
    return WRONG_CREDENTIALS;
  }
  return UNAVAILABLE;
}

function describeSignUpError(error: AuthApiError) {
  if (error.status === 429) {
    return TOO_MANY_ATTEMPTS;
  }
  const isUnmappedExistingUser = error.code === "validation_failed" && error.status === 422;
  if (error.code === "user_already_exists" || isUnmappedExistingUser) {
    return EMAIL_TAKEN;
  }
  if (error.code === "weak_password") {
    return describePasswordError(error);
  }
  return "Couldn’t create your account. Try again.";
}
