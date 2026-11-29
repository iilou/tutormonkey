import type { ReactNode } from "react";

import { CitationLinks } from "@/components/ui/citation-links";
import { Icon } from "@/components/ui/icon";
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
    return <p className="text-muted-foreground">No messages yet.</p>;
  }

  return (
    <ol role="list" aria-label="Conversation history" className="flex flex-col gap-5">
      {messages.map((message) =>
        message.role === "user" ? (
          <QuestionBubble key={message.id} content={message.content} />
        ) : (
          <li key={message.id} className="space-y-2">
            <AssistantHeading status={message.status === "completed" ? null : statusLabels[message.status]} />
            {message.model && <p className="wrap-anywhere text-xs text-muted-foreground">{message.model}</p>}
            <MessageContent content={message.content} />
            {message.citations.length > 0 && (
              <CitationLinks
                citations={message.citations}
                currentDocumentId={documentId}
                onGoToLocation={onGoToLocation}
              />
            )}
            {message.status === "completed" && message.content.trim() && renderMessageAction(message)}
          </li>
        ),
      )}
      {liveReply && (
        <>
          <QuestionBubble content={liveReply.question} />
          <li className="space-y-2">
            <AssistantHeading status="In progress" />
            <MessageContent content={liveReply.content} />
          </li>
        </>
      )}
    </ol>
  );
}

function QuestionBubble({ content }: { content: string }) {
  return (
    <li className="max-w-[86%] self-end rounded-xl bg-chat-bubble px-3 py-2.5">
      <span className="sr-only">You</span>
      <p className="text-[0.8125rem] leading-relaxed wrap-anywhere whitespace-pre-wrap">{content}</p>
    </li>
  );
}

function AssistantHeading({ status }: { status: string | null }) {
  return (
    <p className="flex items-center gap-2 font-serif font-semibold">
      <span className="rounded-md bg-accent p-1.5">
        <Icon name="chat" />
      </span>
      <span>
        Assistant{status && ` · ${status}`}
      </span>
    </p>
  );
}
