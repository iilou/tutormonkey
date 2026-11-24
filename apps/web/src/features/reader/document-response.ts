import "server-only";

import { NextResponse } from "next/server";

import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";

const headers = { "Cache-Control": "private, no-store" };

export function documentError(status: number, code: string, detail: string) {
  return NextResponse.json({ code, detail }, { status, headers });
}

export async function documentResponse(
  params: Promise<{ documentId: string }>,
  action: (documentId: string, accessToken: string) => Promise<unknown>,
  { writable = false } = {},
) {
  const session = await getVerifiedSession({ writable });
  if (!session) {
    return documentError(401, "unauthorized", "Authentication required");
  }

  const { documentId } = await params;
  try {
    const result = await action(documentId, session.accessToken);
    return result === undefined
      ? new Response(null, { status: 204, headers })
      : NextResponse.json(result, { headers });
  } catch (error) {
    if (!(error instanceof ApiError)) {
      throw error;
    }
    return documentError(error.status, error.code, error.message);
  }
}
