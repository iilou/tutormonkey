import type { ReactNode } from "react";

import { MarkdownContent } from "@/components/ui/markdown-content";
import type { Message, MessageScope } from "@/types/api";

import type { LiveReply } from "../hooks/use-chat-stream";
import { buildTranscript, type TranscriptCard } from "../utils/transcript";

const statusLabels = {
  stopped: "Stopped",
  failed: "Failed",
} as const;

const scopeTags = {
  global: "(global)",
  course: "(course)",
  none: "(blind)",
} as const;

type MessageListProps = {
  messages: Message[];
  cards?: TranscriptCard[];
  hasOlderMessages?: boolean;
  liveReply: LiveReply | null;
  documentId: string;
  conversationId: string;
  renderMessageAction: (message: Message) => ReactNode;
};

export function MessageList({
  messages,
  cards = [],
  hasOlderMessages = false,
  liveReply,
  documentId,
  conversationId,
  renderMessageAction,
}: MessageListProps) {
  const transcript = buildTranscript(messages, cards, hasOlderMessages);
  if (transcript.length === 0 && !liveReply) {
    return <p className="text-fg-muted">No messages yet.</p>;
  }

  return (
    <ol role="list" aria-label="Conversation history" className="flex flex-col gap-6 text-sm">
      {transcript.map((item) => {
        if (item.type === "card") {
          return <li key={item.card.id}>{item.card.node}</li>;
        }
        const { message } = item;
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
            <AssistantMeta model={message.model} scope={message.scope} status={status} />
            <MarkdownContent
              content={message.content}
              citations={message.citations}
              currentDocumentId={documentId}
              conversationId={conversationId}
            />
            {canAct && renderMessageAction(message)}
          </li>
        );
      })}
      {liveReply && (
        <>
          <QuestionBubble content={liveReply.question} />
          <li className="flex flex-col gap-2">
            <AssistantMeta model={null} status="In progress" />
            <MarkdownContent content={liveReply.content} />
          </li>
        </>
      )}
    </ol>
  );
}

function QuestionBubble({ content }: { content: string }) {
  return (
    <li className="max-w-[85%] self-end rounded-control bg-surface-subtle px-3 py-2">
      <span className="sr-only">You</span>
      <p className="leading-relaxed wrap-anywhere whitespace-pre-wrap text-fg-secondary">{content}</p>
    </li>
  );
}

type AssistantMetaProps = {
  model: string | null;
  scope?: MessageScope | null;
  status: string | null;
};

function AssistantMeta({ model, scope = null, status }: AssistantMetaProps) {
  let label = model ?? "assistant";
  if (scope && scope !== "document") {
    label = `${label} ${scopeTags[scope]}`;
  }
  return (
    <p className="flex items-center justify-between gap-2 font-mono text-xs text-fg-muted">
      <span className="truncate">
        <span className="sr-only">Assistant </span>
        {label}
      </span>
      {status && <span className="shrink-0">{status}</span>}
    </p>
  );
}
