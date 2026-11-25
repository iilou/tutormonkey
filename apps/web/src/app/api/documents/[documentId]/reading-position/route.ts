import { saveReadingPosition } from "@/features/reader/api";
import { apiErrorResponse, authenticatedApiResponse } from "@/lib/api/authenticated-response";
import { ApiError } from "@/lib/api/http";
import { getAppOrigin } from "@/lib/supabase/config";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/documents/[documentId]/reading-position">,
) {
  if (request.headers.get("origin") !== getAppOrigin()) {
    return apiErrorResponse(403, "forbidden", "Origin not allowed");
  }

  const { documentId } = await context.params;
  return authenticatedApiResponse(async (token) => {
    const position: unknown = await request.json().catch(() => {
      throw new ApiError(422, "validation_error", "Invalid request");
    });
    await saveReadingPosition(documentId, token, position, request.signal);
  }, { writable: true });
}
