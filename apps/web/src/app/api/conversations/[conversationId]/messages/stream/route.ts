import { streamChat } from "@/features/chat/api";
import { apiErrorResponse, authenticatedApiResponse } from "@/lib/api/authenticated-response";
import { ApiError } from "@/lib/api/http";
import { getAppOrigin } from "@/lib/supabase/config";
import { isUuid } from "@/lib/utils";

const MAX_BODY_BYTES = 128 * 1024;

export async function POST(
  request: Request, context: RouteContext<"/api/conversations/[conversationId]/messages/stream">,
) {
  if (request.headers.get("origin") !== getAppOrigin()) {
    return apiErrorResponse(403, "forbidden", "Origin not allowed");
  }
  const { conversationId } = await context.params;
  const key = request.headers.get("idempotency-key");
  if (!isUuid(conversationId) || !isUuid(key)) {
    return apiErrorResponse(422, "validation_error", "Invalid conversation or request ID.");
  }
  return authenticatedApiResponse(async (token) => {
    const body = await readBody(request);
    const upstream = await streamChat(conversationId, key, body, token, request.signal);
    if (!upstream.body || !upstream.headers.get("content-type")?.startsWith("text/event-stream")) {
      await upstream.body?.cancel();
      throw new ApiError(502, "stream_unavailable", "The chat stream was unavailable.");
    }
    return new Response(upstream.body, { headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Accel-Buffering": "no",
    } });
  }, { writable: true });
}

async function readBody(request: Request) {
  if (!request.body) throw new ApiError(422, "validation_error", "Invalid request.");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let body = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return body + decoder.decode();
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) throw new ApiError(413, "payload_too_large", "The chat request is too large.");
      body += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof ApiError || request.signal.aborted) throw error;
    throw new ApiError(422, "validation_error", "Invalid request.");
  } finally {
    reader.releaseLock();
  }
}
