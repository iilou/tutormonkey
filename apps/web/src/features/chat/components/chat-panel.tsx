"use client";

import { type ReactNode, useCallback } from "react";

import { LoadError } from "@/components/ui/load-error";
import { Surface } from "@/components/ui/surface";
import type { ChatModel, Message, MessageScope } from "@/types/api";

import type { ActiveConversation } from "../hooks/use-active-conversation";
import type { ReplyCallbacks } from "../hooks/use-chat-stream";
import { type ChatReader, useComposer } from "../hooks/use-composer";
import { useQuestionFocus } from "../hooks/use-question-focus";
import { ChatContextPreview } from "./chat-context-preview";
import { ComposerControls } from "./composer-controls";
import { ConversationChat } from "./conversation-chat";
import { ConversationHeader } from "./conversation-header";
import type { MessageExtras } from "./conversation-messages";

const NOTICE_STYLES = "mx-4 my-3 sm:mx-6";

type ChatPanelProps = {
  documentId: string;
  conversation: ActiveConversation;
  defaultScope: MessageScope;
  reader: ChatReader;
  questionFocusRequest?: number;
  modelIcon?: ReactNode;
  replies?: ReplyCallbacks;
  messageExtras: Omit<MessageExtras, "renderAddon"> & {
    renderAddon?: (message: Message, model: ChatModel | undefined) => ReactNode;
  };
};

export function ChatPanel({
  documentId,
  conversation,
  defaultScope,
  reader,
  questionFocusRequest = 0,
  modelIcon,
  replies,
  messageExtras,
}: ChatPanelProps) {
  const { conversationsQuery, activeConversation } = conversation;
  const composer = useComposer(reader, defaultScope);
  const { model, modelsQuery } = composer;
  const { renderAddon } = messageExtras;
  const renderAddonForModel = useCallback((message: Message) => renderAddon?.(message, model), [renderAddon, model]);
  const hasLoaded = conversationsQuery.data !== undefined && modelsQuery.data !== undefined;
  const focus = useQuestionFocus(questionFocusRequest, hasLoaded && (!activeConversation || !model));

  const contextPreview = (
    <ChatContextPreview
      selections={reader.selections}
      currentPassage={reader.currentPassage}
      fileType={reader.fileType}
      isPageIncluded={composer.isPageIncluded}
      onRemove={reader.onRemoveSelection}
      onTogglePage={composer.togglePage}
    />
  );
  const controls = <ComposerControls composer={composer} modelIcon={modelIcon} />;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {conversationsQuery.isPending && (
        <p role="status" className="px-4 py-3 text-fg-muted sm:px-6">
          Loading chats…
        </p>
      )}
      {conversationsQuery.isLoadingError && (
        <LoadError message="Couldn’t load your chats." onRetry={conversationsQuery.refetch} className={NOTICE_STYLES} />
      )}
      {modelsQuery.isLoadingError && (
        <LoadError message="Couldn’t load the models." onRetry={modelsQuery.refetch} className={NOTICE_STYLES} />
      )}
      {conversationsQuery.data && <ConversationHeader conversation={conversation} />}
      {activeConversation && (
        <ConversationChat
          key={activeConversation.id}
          conversationId={activeConversation.id}
          documentId={documentId}
          settings={composer}
          contextPreview={contextPreview}
          controls={controls}
          focus={focus}
          replies={replies}
          messageExtras={{ ...messageExtras, renderAddon: renderAddonForModel }}
        />
      )}
      {!activeConversation && (
        <div className="mx-4 mt-auto mb-4 sm:mx-6">
          <Surface variant="floating" padding="sm" className="space-y-3">
            {contextPreview}
            {controls}
          </Surface>
        </div>
      )}
    </div>
  );
}
