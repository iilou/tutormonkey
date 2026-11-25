import { fetchAnnotations } from "@/features/annotations/api";
import { authenticatedApiResponse } from "@/lib/api/authenticated-response";

export async function GET(request: Request, context: RouteContext<"/api/documents/[documentId]/annotations">) {
  const { documentId } = await context.params;
  return authenticatedApiResponse((token) => fetchAnnotations(documentId, token, request.signal));
}
