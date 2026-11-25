import "server-only";

import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";

export async function runAuthenticatedAction<T>(action: (token: string) => Promise<T>) {
  const session = await getVerifiedSession({ writable: true });
  if (!session) {
    return { ok: false, error: "Your session expired. Sign in and try again." } as const;
  }
  try {
    return { ok: true, data: await action(session.accessToken) } as const;
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message } as const;
    }
    throw error;
  }
}
