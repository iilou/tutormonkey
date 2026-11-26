import type { ReactNode } from "react";

import { ReaderIcon } from "@/features/reader/reader-icon";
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
  return messages.length === 0 ? <p className="text-muted-foreground">No messages yet.</p> : (
    <ol role="list" aria-label="Conversation history" className="flex flex-col gap-5">
      {messages.map((message) => (
        message.role === "user" ? (
          <li key={message.id} className="max-w-[86%] self-end rounded-xl bg-chat-bubble px-3 py-2.5">
            <span className="sr-only">You</span>
            {message.status !== "completed" && <p className="text-xs text-muted-foreground">{statusLabel[message.status]}</p>}
            <p className="wrap-anywhere whitespace-pre-wrap">{message.content}</p>
          </li>
        ) : (
          <li key={message.id} className="space-y-2">
            <p className="flex items-center gap-2 font-serif font-semibold">
              <span className="rounded-md bg-accent p-1.5"><ReaderIcon name="chat" /></span>
              <span>Assistant{message.status !== "completed" && ` · ${statusLabel[message.status]}`}</span>
            </p>
            {message.model && <p className="wrap-anywhere text-xs text-muted-foreground">{message.model}</p>}
            <p className="font-serif text-[1.0625rem] leading-normal wrap-anywhere whitespace-pre-wrap">{message.content}</p>
            {message.id !== "live-reply" && message.status === "completed" && message.content.trim()
              && renderMessageAction(message)}
          </li>
        )
      ))}
    </ol>
  );
}
