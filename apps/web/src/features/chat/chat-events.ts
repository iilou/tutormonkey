import { fetchBrowserStream } from "@/lib/api/client";
import type { Citation } from "@/lib/document-location";

export type RequestStatus = "reserved" | "running" | "completed" | "failed" | "cancelled" | "interrupted";
type Event =
  | { kind: "start" | "done"; messageId: string | null; status: RequestStatus }
  | { kind: "delta"; text: string }
  | { kind: "citations"; citations: Citation[] }
  | { kind: "error" | "notice"; detail: string };

const statuses = new Set<string>(["reserved", "running", "completed", "failed", "cancelled", "interrupted"]);
const MAX_FRAME_LENGTH = 256 * 1024;

export async function readChatEvents(
  conversationId: string, key: string, body: string, signal: AbortSignal, onEvent: (event: Event) => void,
) {
  const response = await fetchBrowserStream(`/api/conversations/${conversationId}/messages/stream`, {
    method: "POST", body, signal,
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
  });
  if (!response.body) throw new Error("Missing chat response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("The stream closed before completion.");
      pending += decoder.decode(value, { stream: true });
      let separator = /\r?\n\r?\n/.exec(pending);
      while (separator) {
        const event = decodeEvent(pending.slice(0, separator.index));
        pending = pending.slice(separator.index + separator[0].length);
        if (event) {
          onEvent(event);
          if (event.kind === "done") return;
        }
        separator = /\r?\n\r?\n/.exec(pending);
      }
      if (pending.length > MAX_FRAME_LENGTH) throw new Error("The chat event was too large.");
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function decodeEvent(frame: string): Event | null {
  if (frame.length > MAX_FRAME_LENGTH) throw new Error("The chat event was too large.");
  const lines = frame.split(/\r?\n/);
  const name = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
  const data = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).replace(/^ /, ""));
  if (!name || !data.length) return null;
  const value = JSON.parse(data.join("\n")) as Record<string, unknown> | null;
  if (value && name === "delta" && typeof value.text === "string") return { kind: name, text: value.text };
  if (value && name === "citations" && Array.isArray(value.citations)) {
    return { kind: name, citations: value.citations };
  }
  if (value && (name === "error" || name === "notice") && typeof value.detail === "string") {
    return { kind: name, detail: value.detail };
  }
  if (
    value && (name === "start" || name === "done")
    && (typeof value.message_id === "string" || value.message_id === null)
    && typeof value.status === "string" && statuses.has(value.status)
  ) {
    return { kind: name, status: value.status as RequestStatus, messageId: value.message_id };
  }
  throw new Error("Invalid chat event.");
}
