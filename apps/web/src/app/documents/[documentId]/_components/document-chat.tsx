"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { getConversationsQueryOptions } from "@/features/chat/api/get-conversations";
import { ChatPanel, type ComposerControls } from "@/features/chat/components/chat-panel";
import { useActiveConversation } from "@/features/chat/hooks/use-active-conversation";
import type { QuizRequest } from "@/features/chat/utils/quiz-request";
import { useDocument } from "@/features/library/api/get-document";
import { useQuizzes } from "@/features/quiz/api/get-quizzes";
import { useStartQuiz } from "@/features/quiz/api/start-quiz";
import { QuizComposer } from "@/features/quiz/components/quiz-composer";
import { QuizSummaryCard } from "@/features/quiz/components/quiz-summary-card";
import type { Quiz } from "@/types/api";

type QuizPanelProps = "conversation" | "cards" | "canStartQuiz" | "onStartQuiz" | "composerNotice" | "renderComposer";

type DocumentChatProps = Omit<ComponentProps<typeof ChatPanel>, QuizPanelProps> & {
  initialConversationId: string | null;
};

type Notice = {
  text: string;
  conversationId: string | undefined;
};

export function DocumentChat({ initialConversationId, ...panelProps }: DocumentChatProps) {
  const { documentId, onReplyFinished = () => {} } = panelProps;
  const queryClient = useQueryClient();
  const conversation = useActiveConversation(initialConversationId);
  const conversationId = conversation.activeConversation?.id;
  const documentQuery = useDocument({ documentId });
  const quizzesQuery = useQuizzes({ conversationId });
  const startQuiz = useStartQuiz();
  const [notice, setNotice] = useState<Notice | null>(null);
  const openConversationId = useRef(conversationId);
  useEffect(() => {
    openConversationId.current = conversationId;
  }, [conversationId]);

  const quizzes = quizzesQuery.data ?? [];
  const activeQuiz = quizzes.find((quiz) => quiz.ended_at === null);
  const finishedQuizzes = quizzes.filter((quiz) => quiz.ended_at !== null);
  const areQuizzesKnown = conversationId === undefined || quizzesQuery.isSuccess;
  const isIndexed = documentQuery.data?.index_status === "ready";

  let composerNotice = "";
  if (startQuiz.isPending) {
    composerNotice = "Writing a question…";
  } else if (notice && notice.conversationId === conversationId) {
    composerNotice = notice.text;
  }

  async function start({ prompt, model }: QuizRequest) {
    if (startQuiz.isPending || !areQuizzesKnown) {
      return false;
    }
    setNotice(null);
    try {
      const data = { model, conversation_id: conversationId ?? null, prompt };
      const quiz = await startQuiz.mutateAsync({ documentId, data });
      if (openConversationId.current === conversationId) {
        conversation.selectConversation(quiz.conversation_id);
      }
      await queryClient.invalidateQueries({ queryKey: getConversationsQueryOptions().queryKey });
      return true;
    } catch (error) {
      setNotice({ text: (error as Error).message, conversationId });
      return false;
    } finally {
      onReplyFinished();
    }
  }

  function renderQuiz(quiz: Quiz, { model, modelControl }: ComposerControls) {
    return (
      <QuizComposer
        key={quiz.id}
        quiz={quiz}
        model={model}
        modelControl={modelControl}
        currentDocumentId={documentId}
        onSpent={onReplyFinished}
        onNotice={(text) => setNotice({ text, conversationId })}
      />
    );
  }

  let renderComposer: ComponentProps<typeof ChatPanel>["renderComposer"];
  if (activeQuiz) {
    renderComposer = (controls) => renderQuiz(activeQuiz, controls);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {quizzesQuery.isError && (
        <p role="alert" className="px-4 py-3 text-danger sm:px-6">
          Couldn’t load your quizzes.{" "}
          <Button variant="link" onClick={() => quizzesQuery.refetch()}>
            Retry quizzes
          </Button>
        </p>
      )}
      <div className="min-h-0 flex-1">
        <ChatPanel
          {...panelProps}
          conversation={conversation}
          cards={finishedQuizzes.map((quiz) => ({
            id: quiz.id,
            createdAt: quiz.created_at,
            node: <QuizSummaryCard quiz={quiz} currentDocumentId={documentId} />,
          }))}
          canStartQuiz={isIndexed && areQuizzesKnown && !activeQuiz && !startQuiz.isPending}
          onStartQuiz={start}
          composerNotice={composerNotice}
          renderComposer={renderComposer}
        />
      </div>
    </div>
  );
}
