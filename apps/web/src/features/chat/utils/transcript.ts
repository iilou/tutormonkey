import type { ReactNode } from "react";

import type { Message } from "@/types/api";

export type TranscriptCard = {
  id: string;
  createdAt: string;
  node: ReactNode;
};

export type TranscriptItem = { type: "message"; message: Message } | { type: "card"; card: TranscriptCard };

export function buildTranscript(
  messages: Message[],
  cards: TranscriptCard[],
  hasOlderMessages: boolean,
): TranscriptItem[] {
  let waiting = [...cards].sort((first, second) => timeOf(first.createdAt) - timeOf(second.createdAt));
  if (hasOlderMessages && messages.length > 0) {
    const oldestLoaded = timeOf(messages[0].created_at);
    waiting = waiting.filter((card) => timeOf(card.createdAt) >= oldestLoaded);
  }

  const items: TranscriptItem[] = [];
  for (const message of messages) {
    while (waiting.length > 0 && timeOf(waiting[0].createdAt) < timeOf(message.created_at)) {
      items.push({ type: "card", card: waiting[0] });
      waiting = waiting.slice(1);
    }
    items.push({ type: "message", message });
  }
  return [...items, ...waiting.map((card): TranscriptItem => ({ type: "card", card }))];
}

function timeOf(timestamp: string) {
  return new Date(timestamp).getTime();
}
