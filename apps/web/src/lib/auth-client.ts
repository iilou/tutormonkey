import { createAuthClient } from "@neon/auth/next";

export const authClient = createAuthClient();

const REFRESH_BEFORE_EXPIRY_MS = 60_000;

let cachedToken: { userId: string; token: string; expiresAt: number } | null = null;

export async function getAccessToken() {
  const { data } = await authClient.getSession();
  const userId = data?.user.id;
  if (!userId) {
    cachedToken = null;
    return null;
  }

  const isFresh = cachedToken?.userId === userId && cachedToken.expiresAt - REFRESH_BEFORE_EXPIRY_MS > Date.now();
  if (isFresh && cachedToken) {
    return cachedToken.token;
  }

  const result = await authClient.token();
  const token = result.data?.token;
  if (!token) {
    return null;
  }
  cachedToken = { userId, token, expiresAt: readExpiry(token) };
  return token;
}

function readExpiry(token: string) {
  const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const claims = JSON.parse(atob(payload)) as { exp: number };
  return claims.exp * 1000;
}
