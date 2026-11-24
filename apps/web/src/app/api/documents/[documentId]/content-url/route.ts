import { fetchContentUrl } from "@/features/reader/api";
import { documentResponse } from "@/features/reader/document-response";

export async function GET(
  request: Request,
  context: RouteContext<"/api/documents/[documentId]/content-url">,
) {
  return documentResponse(context.params, (id, token) => fetchContentUrl(id, token, request.signal));
}
