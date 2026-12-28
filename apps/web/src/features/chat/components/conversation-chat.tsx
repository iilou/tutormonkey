"use client";

import type { ReactNode } from "react";

import type { Message } from "@/types/api";

import { useMessages } from "../api/get-messages";
import { type ReplyCallbacks, useChatStream } from "../hooks/use-chat-stream";
import type { AskSettings } from "../hooks/use-composer";
import type { QuestionFocus } from "../hooks/use-question-focus";
import { contextLimitMessage } from "../utils/selected-passages";
import { ComposerMessages } from "./composer-messages";
import { ConversationMessages, type MessageExtras } from "./conversation-messages";
import { QuestionForm } from "./question-form";

type ConversationChatProps = {
  conversationId: string;
  documentId: string;
  settings: AskSettings;
  contextPreview: ReactNode;
  controls: ReactNode;
  focus: QuestionFocus;
  replies?: ReplyCallbacks;
  messageExtras: MessageExtras;
};

export function ConversationChat({
  conversationId,
  documentId,
  settings,
  contextPreview,
  controls,
  focus,
  replies,
  messageExtras,
}: ConversationChatProps) {
  const { model, scope, page, context } = settings;
  const messagesQuery = useMessages({ conversationId });
  const chat = useChatStream(conversationId, replies);
  const contextError = contextLimitMessage(context);

  function ask(question: string) {
    if (!model) {
      return;
    }
    void chat.send({ question, model: model.id, document_id: documentId, page, context, scope });
    settings.includePage();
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
        documentId={documentId}
        conversationId={conversationId}
        extras={messageExtras}
      />
      <div className="shrink-0 space-y-2 px-4 py-4 sm:px-6 short-screen:py-2">
        <ComposerMessages contextError={contextError} notices={[chat.notice]} />
        <QuestionForm
          hasModel={model !== undefined}
          canAsk={model !== undefined && contextError === null && messagesQuery.data !== undefined}
          isStreaming={chat.isStreaming}
          contextPreview={contextPreview}
          modelControl={controls}
          isFocusRequested={focus.isRequested}
          onFocused={focus.onFocused}
          onAsk={ask}
          onStop={chat.stop}
        />
      </div>
    </div>
  );
}
