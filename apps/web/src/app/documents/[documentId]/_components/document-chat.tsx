"use client";

import { type ComponentProps, type ReactNode, useCallback } from "react";

import { ChatPanel } from "@/features/chat/components/chat-panel";
import { useActiveConversation } from "@/features/chat/hooks/use-active-conversation";
import { useStableCallback } from "@/hooks/use-stable-callback";
import { useCreateQuiz } from "@/features/quiz/api/create-quiz";
import { useQuizzes } from "@/features/quiz/api/get-quizzes";
import { MessageQuiz } from "@/features/quiz/components/message-quiz";
import type { ChatModel, Message } from "@/types/api";

type DocumentChatProps = Omit<ComponentProps<typeof ChatPanel>, "conversation" | "replies" | "messageExtras"> & {
  initialConversationId: string | null;
  onReplyFinished: () => void;
  renderMessageAction: (message: Message) => ReactNode;
};

export function DocumentChat({
  initialConversationId,
  onReplyFinished,
  renderMessageAction,
  ...panelProps
}: DocumentChatProps) {
  const { documentId } = panelProps;
  const onSpent = useStableCallback(onReplyFinished);
  const conversation = useActiveConversation(initialConversationId);
  const conversationId = conversation.activeConversation?.id;
  const quizzesQuery = useQuizzes({ conversationId });
  const createQuiz = useCreateQuiz();
  const newestQuiz = quizzesQuery.data?.at(-1);
  let returnTarget = null;
  if (newestQuiz?.questions.at(-1)?.status === "open") {
    returnTarget = { messageId: newestQuiz.message_id, label: "Back to quiz" };
  }

  const renderQuiz = useCallback(
    (message: Message, model: ChatModel | undefined) => (
      <MessageQuiz
        messageId={message.id}
        conversationId={conversationId}
        model={model}
        currentDocumentId={documentId}
        onSpent={onSpent}
      />
    ),
    [conversationId, documentId, onSpent],
  );

  return (
    <ChatPanel
      {...panelProps}
      conversation={conversation}
      replies={{
        onFinished: onSpent,
        onSaved: (reply, model) => {
          if (reply.has_quiz) {
            createQuiz.mutate({ messageId: reply.message_id, model }, { onSettled: onSpent });
          }
        },
      }}
      messageExtras={{ returnTarget, renderAction: renderMessageAction, renderAddon: renderQuiz }}
    />
  );
}
