import type { ReactNode } from "react";

import { CitationLinks } from "@/components/ui/citation-links";
import type { DocumentLocation, Message } from "@/types/api";

import type { LiveReply } from "../hooks/use-chat-stream";
import { MessageContent } from "./message-content";

const statusLabels = {
  stopped: "Stopped",
  failed: "Failed",
} as const;

type MessageListProps = {
  messages: Message[];
  liveReply: LiveReply | null;
  documentId: string;
  onGoToLocation: (location: DocumentLocation) => void;
  renderMessageAction: (message: Message) => ReactNode;
};

export function MessageList({ messages, liveReply, documentId, onGoToLocation, renderMessageAction }: MessageListProps) {
  if (messages.length === 0 && !liveReply) {
    return <p className="text-fg-muted">No messages yet.</p>;
  }

  return (
    <ol role="list" aria-label="Conversation history" className="flex flex-col gap-6">
      {messages.map((message) => {
        if (message.role === "user") {
          return <QuestionBubble key={message.id} content={message.content} />;
        }
        let status: string | null = null;
        if (message.status !== "completed") {
          status = statusLabels[message.status];
        }
        const canAct = message.status === "completed" && message.content.trim() !== "";
        return (
          <li key={message.id} className="flex flex-col gap-2">
            <AssistantMeta model={message.model} status={status} />
            <MessageContent content={message.content} />
            {message.citations.length > 0 && (
              <CitationLinks
                citations={message.citations}
                currentDocumentId={documentId}
                onGoToLocation={onGoToLocation}
              />
            )}
            {canAct && <div className="border-t border-line-faint pt-2">{renderMessageAction(message)}</div>}
          </li>
        );
      })}
      {liveReply && (
        <>
          <QuestionBubble content={liveReply.question} />
          <li className="flex flex-col gap-2">
            <AssistantMeta model={null} status="In progress" />
            <MessageContent content={liveReply.content} />
          </li>
        </>
      )}
    </ol>
  );
}

function QuestionBubble({ content }: { content: string }) {
  return (
    <li className="max-w-[85%] self-end rounded-control bg-surface-elevated px-3 py-2">
      <span className="sr-only">You</span>
      <p className="leading-relaxed wrap-anywhere whitespace-pre-wrap text-fg-secondary">{content}</p>
    </li>
  );
}

function AssistantMeta({ model, status }: { model: string | null; status: string | null }) {
  return (
    <p className="flex items-center justify-between gap-2 font-mono text-xs text-fg-muted">
      <span className="truncate">
        <span className="sr-only">Assistant </span>
        {model ?? "assistant"}
      </span>
      {status && <span className="shrink-0">{status}</span>}
    </p>
  );
}
