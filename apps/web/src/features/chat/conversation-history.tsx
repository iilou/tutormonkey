import type { ReactNode } from "react";

import { CitationLinks } from "@/components/ui/citation-links";
import { Icon } from "@/components/ui/icon";
import type { NavigateToSource } from "@/lib/document-location";
import type { ConversationEntry, Message } from "./types";

const statusLabel = {
  pending: "Pending",
  streaming: "In progress",
  failed: "Failed",
  cancelled: "Interrupted",
} as const;

export function ConversationHistory({ messages, renderMessageAction, documentId, onNavigate }: {
  messages: ConversationEntry[];
  renderMessageAction: (message: Message) => ReactNode;
  documentId: string;
  onNavigate: NavigateToSource;
}) {
  return messages.length === 0 ? <p className="text-muted-foreground">No messages yet.</p> : (
    <ol role="list" aria-label="Conversation history" className="flex flex-col gap-5">
      {messages.map((entry) => {
        const { message } = entry;
        const key = entry.kind === "saved" ? entry.message.id : `live-${message.role}`;
        return message.role === "user" ? (
          <li key={key} className="max-w-[86%] self-end rounded-xl bg-chat-bubble px-3 py-2.5">
            <span className="sr-only">You</span>
            {message.status !== "completed" && <p className="text-xs text-muted-foreground">{statusLabel[message.status]}</p>}
            <p className="text-[0.8125rem] leading-relaxed wrap-anywhere whitespace-pre-wrap">{message.content}</p>
          </li>
        ) : (
          <li key={key} className="space-y-2">
            <p className="flex items-center gap-2 font-serif font-semibold">
              <span className="rounded-md bg-accent p-1.5"><Icon name="chat" /></span>
              <span>Assistant{message.status !== "completed" && ` · ${statusLabel[message.status]}`}</span>
            </p>
            {message.model && <p className="wrap-anywhere text-xs text-muted-foreground">{message.model}</p>}
            <p className="font-serif text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-wrap">{message.content}</p>
            {!!message.citations?.length && (
              <CitationLinks citations={message.citations} documentId={documentId} onNavigate={onNavigate} />
            )}
            {entry.kind === "saved" && message.status === "completed" && message.content.trim()
              && renderMessageAction(entry.message)}
          </li>
        );
      })}
    </ol>
  );
}
