import { fetchContentUrl } from "@/features/reader/api";
import { authenticatedApiResponse } from "@/lib/api/authenticated-response";

export async function GET(
  request: Request,
  context: RouteContext<"/api/documents/[documentId]/content-url">,
) {
  const { documentId } = await context.params;
  return authenticatedApiResponse((token) => fetchContentUrl(documentId, token, request.signal));
}
