import { fetchMessages } from "@/features/chat/api";
import { authenticatedApiResponse } from "@/lib/api/authenticated-response";

export async function GET(request: Request, context: RouteContext<"/api/conversations/[conversationId]/messages">) {
  const { conversationId } = await context.params;
  return authenticatedApiResponse((token) => fetchMessages(conversationId, token, request.signal));
}
