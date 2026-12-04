"use server";

import type { AuthError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { env } from "@/config/env";
import { paths } from "@/config/paths";
import { requireSignedIn } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import {
  type AuthResult,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
} from "./schemas";

const WRONG_CREDENTIALS = "Wrong username, email or password.";
const UNAVAILABLE = "Sign-in is unavailable right now. Try again.";
const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a few minutes and try again.";

export async function signInWithPassword(input: unknown): Promise<AuthResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return { error: WRONG_CREDENTIALS };
  }

  const lookup = await findEmail(parsed.data.identifier);
  if (lookup.error) {
    return { error: UNAVAILABLE };
  }
  if (!lookup.email) {
    return { error: WRONG_CREDENTIALS };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: lookup.email,
    password: parsed.data.password,
  });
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

  const taken = await isUsernameTaken(username);
  if (taken === null) {
    return { error: UNAVAILABLE };
  }
  if (taken) {
    return { usernameError: "That username is taken." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username },
      emailRedirectTo: new URL(paths.authCallback.getHref(), env.APP_URL).href,
    },
  });
  if (error) {
    return { error: describeSignUpError(error) };
  }
  if (data.session) {
    redirect(paths.library.getHref());
  }
  return { notice: `Check ${email} for a link to confirm your account.` };
}

export async function sendPasswordReset(input: unknown): Promise<AuthResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email." };
  }

  const supabase = await createSupabaseServerClient();
  const callback = paths.authCallback.getHref(paths.resetPassword.getHref());
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: new URL(callback, env.APP_URL).href,
  });
  const isRateLimited = error?.status === 429;
  if (isRateLimited) {
    return { error: TOO_MANY_ATTEMPTS };
  }
  return { notice: "If an account uses that email, a reset link is on its way." };
}

export async function updatePassword(input: unknown): Promise<AuthResult> {
  await requireSignedIn();
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form and try again." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error?.code === "same_password") {
    return { error: "Choose a password you haven’t used before." };
  }
  if (error?.code === "weak_password") {
    return { error: "Choose a stronger password." };
  }
  if (error) {
    return { error: "Couldn’t update your password. Try again." };
  }
  redirect(paths.library.getHref());
}

async function findEmail(identifier: string) {
  const isEmail = identifier.includes("@");
  if (isEmail) {
    return { email: identifier, error: null };
  }
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("email_for_username", { target_username: identifier });
  return { email: data as string | null, error };
}

async function isUsernameTaken(username: string) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("user_id")
    .eq("username", username)
    .maybeSingle();
  if (error) {
    return null;
  }
  return data !== null;
}

function describeSignInError(error: AuthError) {
  if (error.code === "email_not_confirmed") {
    return "Confirm your email first. The link is in your inbox.";
  }
  if (error.status === 429) {
    return TOO_MANY_ATTEMPTS;
  }
  if (error.code === "invalid_credentials") {
    return WRONG_CREDENTIALS;
  }
  return UNAVAILABLE;
}

function describeSignUpError(error: AuthError) {
  if (error.status === 429) {
    return TOO_MANY_ATTEMPTS;
  }
  if (error.code === "weak_password") {
    return "Choose a stronger password.";
  }
  if (error.code === "user_already_exists") {
    return "An account with that email already exists. Sign in or reset your password.";
  }
  return "Couldn’t create your account. Try again.";
}
