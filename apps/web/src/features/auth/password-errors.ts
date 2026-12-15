import type { AuthError } from "@supabase/supabase-js";

export function describePasswordError(error: AuthError) {
  if (error.code === "same_password") {
    return "Choose a password you haven’t used before.";
  }
  if (error.code === "weak_password") {
    return "Choose a stronger password.";
  }
  if (error.code === "reauthentication_needed") {
    return "Sign out and sign in again, then change your password.";
  }
  return "Couldn’t update your password. Try again.";
}
