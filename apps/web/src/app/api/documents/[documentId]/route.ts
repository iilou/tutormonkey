import { fetchDocumentMetadata } from "@/features/library/api";
import { authenticatedApiResponse } from "@/lib/api/authenticated-response";

export async function GET(request: Request, context: RouteContext<"/api/documents/[documentId]">) {
  const { documentId } = await context.params;
  return authenticatedApiResponse((token) => fetchDocumentMetadata(documentId, token, request.signal));
}
