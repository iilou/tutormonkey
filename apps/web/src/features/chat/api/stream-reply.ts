import { apiRequest } from "@/lib/api-client";
import type { Citation, MessageStatus, ReaderPassage } from "@/types/api";

import type { ChatScope } from "../utils/chat-scope";

export type ChatInput = {
  question: string;
  model: string;
  document_id: string;
  page: number;
  context: ReaderPassage[];
} & ChatScope;

export type SavedReply = {
  message_id: string;
  status: MessageStatus;
  citations: Citation[];
  has_quiz: boolean;
};

export type ChatEvent =
  | { event: "delta"; data: { text: string } }
  | { event: "notice"; data: { detail: string } }
  | { event: "error"; data: { detail: string } }
  | { event: "done"; data: SavedReply };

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
  if (!response.body) {
    throw new Error("The server sent no reply.");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let unread = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      return;
    }
    unread += value;
    const { events, rest } = parseServerSentEvents(unread);
    unread = rest;
    events.forEach(onEvent);
  }
}

export function parseServerSentEvents(text: string): { events: ChatEvent[]; rest: string } {
  const blocks = text.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events = blocks.map(parseEventBlock);
  return { events, rest };
}

function parseEventBlock(block: string): ChatEvent {
  let event = "";
  let data = "";
  for (const line of block.split("\n")) {
    if (line.startsWith("event: ")) {
      event = line.slice("event: ".length);
    } else if (line.startsWith("data: ")) {
      data = line.slice("data: ".length);
    }
  }
  return { event, data: JSON.parse(data) } as ChatEvent;
}
