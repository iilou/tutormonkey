import { NextResponse } from "next/server";

import { fetchDocumentMetadata } from "@/features/library/api";
import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";

export async function GET(request: Request, context: RouteContext<"/api/documents/[documentId]">) {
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
    const document = await fetchDocumentMetadata(documentId, session.accessToken, request.signal);
    return NextResponse.json(document, { headers });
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
