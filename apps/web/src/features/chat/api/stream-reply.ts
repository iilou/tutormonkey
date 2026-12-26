import { apiRequest } from "@/lib/api-client";
import type { ReaderPassage } from "@/types/api";

import { type ChatEvent, readChatEvents } from "../utils/chat-events";
import type { ChatScope } from "../utils/chat-scope";

export type ChatInput = {
  question: string;
  model: string;
  document_id: string;
  page: number;
  context: ReaderPassage[];
} & ChatScope;

type StreamReplyInput = {
  conversationId: string;
  data: ChatInput;
  signal: AbortSignal;
  onEvent: (event: ChatEvent) => void;
};

export async function streamReply({ conversationId, data, signal, onEvent }: StreamReplyInput) {
  const response = await apiRequest(`/conversations/${conversationId}/messages/stream`, {
    method: "POST",
    body: data,
    signal,
  });
  await readChatEvents(response, onEvent);
}
