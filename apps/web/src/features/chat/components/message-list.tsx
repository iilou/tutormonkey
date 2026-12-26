import type { ReactNode } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { MarkdownContent } from "@/components/ui/markdown-content";
import type { Message, MessageScope } from "@/types/api";

import type { LiveReply } from "../hooks/use-chat-stream";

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
  liveReply: LiveReply | null;
  documentId: string;
  conversationId: string;
  renderMessageAction: (message: Message) => ReactNode;
  renderMessageAddon?: (message: Message) => ReactNode;
};

export function MessageList({
  messages,
  liveReply,
  documentId,
  conversationId,
  renderMessageAction,
  renderMessageAddon,
}: MessageListProps) {
  if (messages.length === 0 && !liveReply) {
    return <EmptyState size="panel" title="No messages yet" message="Ask a question about this document." />;
  }

  return (
    <ol role="list" aria-label="Chat history" className="flex flex-col gap-6 text-sm">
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
            <AssistantMeta model={message.model} scope={message.scope} status={status} />
            <MarkdownContent
              content={message.content}
              citations={message.citations}
              currentDocumentId={documentId}
              conversationId={conversationId}
            />
            {message.has_quiz && renderMessageAddon && (
              <div data-message-addon={message.id} tabIndex={-1} className="flex scroll-mt-6 flex-col outline-none">
                {renderMessageAddon(message)}
              </div>
            )}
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
