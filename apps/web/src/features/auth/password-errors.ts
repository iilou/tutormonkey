export type AuthApiError = {
  code?: string;
  status?: number;
};

export const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a few minutes and try again.";

export function describePasswordError(error: AuthApiError) {
  if (error.status === 429) {
    return TOO_MANY_ATTEMPTS;
  }
  if (error.code === "PASSWORD_TOO_SHORT") {
    return "Use at least 8 characters.";
  }
  if (error.code === "PASSWORD_TOO_LONG") {
    return "Use at most 72 characters.";
  }
  if (error.code === "CREDENTIAL_ACCOUNT_NOT_FOUND") {
    return "This account signs in with Google, so it has no password to change.";
  }
  return "Couldn’t update your password. Try again.";
}
