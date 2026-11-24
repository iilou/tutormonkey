import { saveReadingPosition } from "@/features/reader/api";
import { documentError, documentResponse } from "@/features/reader/document-response";
import { ApiError } from "@/lib/api/http";
import { getAppOrigin } from "@/lib/supabase/config";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/documents/[documentId]/reading-position">,
) {
  if (request.headers.get("origin") !== getAppOrigin()) {
    return documentError(403, "forbidden", "Origin not allowed");
  }

  return documentResponse(context.params, async (id, token) => {
    const position: unknown = await request.json().catch(() => {
      throw new ApiError(422, "validation_error", "Invalid request");
    });
    await saveReadingPosition(id, token, position, request.signal);
  }, { writable: true });
}
