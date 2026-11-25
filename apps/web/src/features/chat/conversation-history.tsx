import type { ReactNode } from "react";

import type { Message } from "./types";

const statusLabel = {
  pending: "Pending",
  streaming: "In progress",
  failed: "Failed",
  cancelled: "Interrupted",
} as const;

export function ConversationHistory({ messages, renderMessageAction }: {
  messages: Message[];
  renderMessageAction: (message: Message) => ReactNode;
}) {
  return messages.length === 0 ? <p>No messages yet.</p> : (
    <ol aria-label="Conversation history" className="max-h-64 space-y-2 overflow-auto">
      {messages.map((message) => (
        <li key={message.id} className="rounded-md border bg-background p-2">
          <p className="font-medium">
            {message.role === "user" ? "You" : "Assistant"}
            {message.status !== "completed" && ` · ${statusLabel[message.status]}`}
          </p>
          {message.model && <p className="break-all text-xs text-muted-foreground">{message.model}</p>}
          <p className="wrap-anywhere whitespace-pre-wrap">{message.content}</p>
          {message.id !== "live-reply" && message.role === "assistant"
            && message.status === "completed" && message.content.trim()
            && renderMessageAction(message)}
        </li>
      ))}
    </ol>
  );
}
