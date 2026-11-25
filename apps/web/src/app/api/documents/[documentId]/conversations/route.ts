import { fetchConversations } from "@/features/chat/api";
import { authenticatedApiResponse } from "@/lib/api/authenticated-response";

export async function GET(request: Request, context: RouteContext<"/api/documents/[documentId]/conversations">) {
  const { documentId } = await context.params;
  return authenticatedApiResponse((token) => fetchConversations(documentId, token, request.signal));
}
