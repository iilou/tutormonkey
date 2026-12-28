"use client";

import { type ComponentProps, useCallback } from "react";

import { ChatPanel } from "@/features/chat/components/chat-panel";
import { useActiveConversation } from "@/features/chat/hooks/use-active-conversation";
import { useStableCallback } from "@/hooks/use-stable-callback";
import { useCreateQuiz } from "@/features/quiz/api/create-quiz";
import { useQuizzes } from "@/features/quiz/api/get-quizzes";
import { MessageQuiz } from "@/features/quiz/components/message-quiz";

type QuizPanelProps = "conversation" | "onReplySaved" | "renderMessageAddon" | "returnTarget";

type DocumentChatProps = Omit<ComponentProps<typeof ChatPanel>, QuizPanelProps> & {
  initialConversationId: string | null;
};

export function DocumentChat({ initialConversationId, ...panelProps }: DocumentChatProps) {
  const { documentId } = panelProps;
  const onReplyFinished = useStableCallback(() => panelProps.onReplyFinished?.());
  const conversation = useActiveConversation(initialConversationId);
  const conversationId = conversation.activeConversation?.id;
  const quizzesQuery = useQuizzes({ conversationId });
  const createQuiz = useCreateQuiz();
  const newestQuiz = quizzesQuery.data?.at(-1);
  let returnTarget = null;
  if (newestQuiz?.questions.at(-1)?.status === "open") {
    returnTarget = { messageId: newestQuiz.message_id, label: "Back to quiz" };
  }

  const renderQuiz = useCallback<NonNullable<ComponentProps<typeof ChatPanel>["renderMessageAddon"]>>(
    (message, model) => (
      <MessageQuiz
        messageId={message.id}
        conversationId={conversationId}
        model={model}
        currentDocumentId={documentId}
        onSpent={onReplyFinished}
      />
    ),
    [conversationId, documentId, onReplyFinished],
  );

  return (
    <ChatPanel
      {...panelProps}
      conversation={conversation}
      onReplySaved={(reply, model) => {
        if (reply.has_quiz) {
          createQuiz.mutate({ messageId: reply.message_id, model }, { onSettled: onReplyFinished });
        }
      }}
      returnTarget={returnTarget}
      renderMessageAddon={renderQuiz}
    />
  );
}
