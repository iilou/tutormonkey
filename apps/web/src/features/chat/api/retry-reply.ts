import { apiRequest } from "@/lib/api-client";

import { type ChatEvent, readChatEvents } from "../utils/chat-events";
import type { MessageScope } from "@/types/api";

export type RetryInput = { model: string; scope: MessageScope };

type RetryReplyInput = {
  conversationId: string;
  questionId: string;
  data: RetryInput;
  signal: AbortSignal;
  onEvent: (event: ChatEvent) => void;
};

export async function retryReply({ conversationId, questionId, data, signal, onEvent }: RetryReplyInput) {
  const response = await apiRequest(`/conversations/${conversationId}/messages/${questionId}/retry`, {
    method: "POST",
    body: data,
    signal,
  });
  await readChatEvents(response, onEvent);
}
