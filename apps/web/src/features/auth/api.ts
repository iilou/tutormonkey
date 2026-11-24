import "server-only";

export async function verifyApiSession(accessToken: string, userId: string): Promise<boolean> {
  try {
    const response = await fetch(new URL("/auth/session", process.env.TUTORMONKEY_API_URL), {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(2000),
    });
    return response.ok && (await response.json()).user_id === userId;
  } catch {
    return false;
  }
}
