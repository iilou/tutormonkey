"use server";

import { env } from "@/config/env";
import { paths } from "@/config/paths";
import { requireSignedIn } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { describePasswordError } from "./password-errors";
import { type AuthResult, changeEmailSchema, resetPasswordSchema } from "./schemas";

export async function changePassword(input: unknown): Promise<AuthResult> {
  await requireSignedIn();
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form and try again." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { error: describePasswordError(error) };
  }
  return { notice: "Password updated." };
}

export async function changeEmail(input: unknown): Promise<AuthResult> {
  await requireSignedIn();
  const parsed = changeEmailSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter a valid email." };
  }
  const newEmail = parsed.data.email.toLowerCase();

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  const isSameEmail = data.user?.email?.toLowerCase() === newEmail;
  if (isSameEmail) {
    return { error: "That’s already your email." };
  }

  const { error } = await supabase.auth.updateUser(
    { email: newEmail },
    { emailRedirectTo: new URL(paths.authCallback.getHref(), env.APP_URL).href },
  );
  if (error?.status === 429) {
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }
  if (error?.code === "email_exists") {
    return { error: "An account with that email already exists." };
  }
  if (error) {
    return { error: "Couldn’t change your email. Try again." };
  }
  return { notice: `Check ${newEmail} for a link to confirm the change.` };
}
