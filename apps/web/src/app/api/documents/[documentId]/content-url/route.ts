import { NextResponse } from "next/server";

import { fetchContentUrl } from "@/features/reader/api";
import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";

export async function GET(
  request: Request,
  context: RouteContext<"/api/documents/[documentId]/content-url">,
) {
  const headers = { "Cache-Control": "private, no-store" };
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json(
      { code: "unauthorized", detail: "Authentication required" },
      { status: 401, headers },
    );
  }

  const { documentId } = await context.params;
  try {
    const content = await fetchContentUrl(documentId, session.accessToken, request.signal);
    return NextResponse.json(content, { headers });
  } catch (error) {
    if (!(error instanceof ApiError)) {
      throw error;
    }
    return NextResponse.json(
      { code: error.code, detail: error.message },
      { status: error.status, headers },
    );
  }
}
