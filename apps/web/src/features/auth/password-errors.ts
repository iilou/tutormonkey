export type AuthApiError = {
  code?: string;
  status?: number;
};

export const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a few minutes and try again.";

export function describeCodeError(error: AuthApiError) {
  if (error.code === "validation_failed") {
    return "That code is wrong or has expired. Request a new one.";
  }
  if (error.code === "feature_not_supported" || error.status === 429) {
    return TOO_MANY_ATTEMPTS;
  }
  return undefined;
}

export function describePasswordError(error: AuthApiError) {
  if (error.status === 429) {
    return TOO_MANY_ATTEMPTS;
  }
  if (error.code === "weak_password") {
    return "Use 8 to 72 characters.";
  }
  if (error.code === "identity_not_found") {
    return "This account signs in with Google, so it has no password to change.";
  }
  return "Couldn’t update your password. Try again.";
}
