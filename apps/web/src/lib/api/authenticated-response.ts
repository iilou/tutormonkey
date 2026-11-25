import "server-only";

import { NextResponse } from "next/server";

import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";

const headers = { "Cache-Control": "private, no-store" };

export function apiErrorResponse(status: number, code: string, detail: string) {
  return NextResponse.json({ code, detail }, { status, headers });
}

export async function authenticatedApiResponse(
  action: (accessToken: string) => Promise<unknown>,
  { writable = false } = {},
) {
  const session = await getVerifiedSession({ writable });
  if (!session) {
    return apiErrorResponse(401, "unauthorized", "Authentication required");
  }

  try {
    const result = await action(session.accessToken);
    if (result instanceof Response) return result;
    return result === undefined
      ? new Response(null, { status: 204, headers })
      : NextResponse.json(result, { headers });
  } catch (error) {
    if (!(error instanceof ApiError)) {
      throw error;
    }
    return apiErrorResponse(error.status, error.code, error.message);
  }
}
