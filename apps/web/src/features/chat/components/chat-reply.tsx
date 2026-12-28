import { RotateCcw } from "lucide-react";
import { memo, type ReactNode } from "react";

import { IconButton } from "@/components/ui/button";
import { MarkdownContent } from "@/components/ui/markdown-content";
import type { Message } from "@/types/api";

import { AssistantMeta } from "./assistant-meta";
import { CopyReplyButton } from "./copy-reply-button";
import { MissingReply } from "./missing-reply";

const statusLabels = {
  completed: null,
  stopped: "Stopped",
  failed: "Failed",
} as const;

export type ReplyContext = {
  documentId: string;
  conversationId: string;
  renderMessageAction: (message: Message) => ReactNode;
  renderMessageAddon?: (message: Message) => ReactNode;
};

type ChatReplyProps = ReplyContext & {
  message: Message;
  onRetry?: () => void;
};

export const ChatReply = memo(function ChatReply({
  message,
  documentId,
  conversationId,
  renderMessageAction,
  renderMessageAddon,
  onRetry,
}: ChatReplyProps) {
  const isFinished = message.status === "completed";
  const hasText = message.content.trim() !== "";
  if (!isFinished && !hasText) {
    return <MissingReply isStopped={message.status === "stopped"} onRetry={onRetry} />;
  }
  const canUse = isFinished && hasText && !message.is_quiz_intro;

  return (
    <div className="flex flex-col gap-2">
      <AssistantMeta model={message.model} scope={message.scope} status={statusLabels[message.status]} />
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
      {(canUse || onRetry) && (
        <div className="-ml-1.5 flex flex-wrap items-center gap-1">
          {canUse && <CopyReplyButton message={message} documentId={documentId} />}
          {onRetry && (
            <IconButton label="Try again" size="sm" onClick={onRetry}>
              <RotateCcw />
            </IconButton>
          )}
          {canUse && renderMessageAction(message)}
        </div>
      )}
    </div>
  );
});
