import type { Citation, MessageStatus } from "@/types/api";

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

export async function readChatEvents(response: Response, onEvent: (event: ChatEvent) => void) {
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
