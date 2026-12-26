"use server";

import { requireSignedIn } from "@/lib/auth";
import { neonAuth } from "@/lib/neon-auth";

import { describePasswordError } from "./password-errors";
import { type AuthResult, changePasswordSchema } from "./schemas";

export async function changePassword(input: unknown): Promise<AuthResult> {
  await requireSignedIn();
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Check the form and try again." };
  }

  const { error } = await neonAuth.changePassword({
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.password,
    revokeOtherSessions: false,
  });
  if (error?.code === "invalid_credentials") {
    return { currentPasswordError: "Your current password is wrong." };
  }
  if (error) {
    return { error: describePasswordError(error) };
  }
  return { notice: "Password updated." };
}
