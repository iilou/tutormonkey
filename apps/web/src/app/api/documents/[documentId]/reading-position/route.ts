import { NextResponse } from "next/server";

import { saveReadingPosition } from "@/features/reader/api";
import { ApiError } from "@/lib/api/http";
import { getVerifiedSession } from "@/lib/auth";
import { getAppOrigin } from "@/lib/supabase/config";

const headers = { "Cache-Control": "private, no-store" };

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/documents/[documentId]/reading-position">,
) {
  if (request.headers.get("origin") !== getAppOrigin()) {
    return NextResponse.json({ code: "forbidden", detail: "Origin not allowed" }, { status: 403, headers });
  }
  const session = await getVerifiedSession({ writable: true });
  if (!session) {
    return NextResponse.json(
      { code: "unauthorized", detail: "Authentication required" },
      { status: 401, headers },
    );
  }

  let position: unknown;
  try {
    position = await request.json();
  } catch {
    return NextResponse.json(
      { code: "validation_error", detail: "Invalid request" },
      { status: 422, headers },
    );
  }
  const { documentId } = await context.params;
  try {
    const document = await saveReadingPosition(documentId, session.accessToken, position, request.signal);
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
