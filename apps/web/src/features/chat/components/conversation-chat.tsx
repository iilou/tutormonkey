"use client";

import type { ReactNode } from "react";

import type { ChatModel, Message, MessageScope, ReaderPassage } from "@/types/api";

import { useMessages } from "../api/get-messages";
import { useChatStream } from "../hooks/use-chat-stream";
import type { SavedReply } from "../utils/chat-events";
import { contextLimitMessage } from "../utils/selected-passages";
import { ComposerMessages } from "./composer-messages";
import { ConversationMessages, type ReturnTarget } from "./conversation-messages";
import { QuestionForm } from "./question-form";

type ConversationChatProps = {
  conversationId: string;
  documentId: string;
  page: number;
  model: ChatModel | undefined;
  scope: MessageScope;
  context: ReaderPassage[];
  contextPreview: ReactNode;
  onSent: () => void;
  onReplyFinished?: () => void;
  modelControl: ReactNode;
  focusQuestion?: boolean;
  onQuestionFocused?: () => void;
  onReplySaved?: (reply: SavedReply, model: string) => void;
  returnTarget?: ReturnTarget | null;
  renderMessageAction: (message: Message) => ReactNode;
  renderMessageAddon?: (message: Message) => ReactNode;
};

export function ConversationChat({
  conversationId,
  documentId,
  page,
  model,
  scope,
  context,
  contextPreview,
  onSent,
  onReplyFinished,
  modelControl,
  focusQuestion = false,
  onQuestionFocused = () => {},
  onReplySaved,
  returnTarget = null,
  renderMessageAction,
  renderMessageAddon,
}: ConversationChatProps) {
  const messagesQuery = useMessages({ conversationId });
  const chat = useChatStream(conversationId, { onReplySaved, onReplyFinished });
  const contextError = contextLimitMessage(context);

  function ask(question: string) {
    if (!model) {
      return;
    }
    void chat.send({ question, model: model.id, document_id: documentId, page, context, scope });
    onSent();
  }

  function retry(question: Message) {
    if (!model) {
      return;
    }
    void chat.retry(question, { model: model.id, scope });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:min-h-72">
      <ConversationMessages
        messagesQuery={messagesQuery}
        liveReply={chat.liveReply}
        isSettling={chat.isSettling}
        onRetry={model && retry}
        returnTarget={returnTarget}
        documentId={documentId}
        conversationId={conversationId}
        renderMessageAction={renderMessageAction}
        renderMessageAddon={renderMessageAddon}
      />
      <div className="shrink-0 space-y-2 px-4 py-4 sm:px-6 short-screen:py-2">
        <ComposerMessages contextError={contextError} notices={[chat.notice]} />
        <QuestionForm
          hasModel={model !== undefined}
          canAsk={model !== undefined && contextError === null && messagesQuery.data !== undefined}
          isStreaming={chat.isStreaming}
          contextPreview={contextPreview}
          modelControl={modelControl}
          isFocusRequested={focusQuestion}
          onFocused={onQuestionFocused}
          onAsk={ask}
          onStop={chat.stop}
        />
      </div>
    </div>
  );
}
