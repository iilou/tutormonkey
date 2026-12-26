"use client";

import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import type { ChatModel } from "@/types/api";

import { useCreateQuiz, useQuizCreation } from "../api/create-quiz";
import { useQuizzes } from "../api/get-quizzes";
import { QuizCard } from "./quiz-card";

type MessageQuizProps = {
  messageId: string;
  conversationId: string | undefined;
  model: ChatModel | undefined;
  currentDocumentId: string;
  onSpent: () => void;
};

export function MessageQuiz({ messageId, conversationId, model, currentDocumentId, onSpent }: MessageQuizProps) {
  const quizzesQuery = useQuizzes({ conversationId });
  const createQuiz = useCreateQuiz();
  const creation = useQuizCreation(messageId);
  const quiz = quizzesQuery.data?.find((item) => item.message_id === messageId);

  if (quiz) {
    return <QuizCard quiz={quiz} model={model} currentDocumentId={currentDocumentId} onSpent={onSpent} />;
  }
  if (creation.isPending) {
    return <QuizStatus text="Writing a question…" />;
  }
  if (creation.refusal) {
    return <QuizStatus text={creation.refusal} />;
  }
  if (quizzesQuery.isPending) {
    return <QuizStatus text="Loading the quiz…" />;
  }
  if (quizzesQuery.isError) {
    return <LoadError message="Couldn’t load the quiz." onRetry={quizzesQuery.refetch} />;
  }
  return (
    <Button
      size="sm"
      className="self-start"
      disabled={model === undefined}
      onClick={() => {
        if (model) {
          createQuiz.mutate({ messageId, model: model.id }, { onSettled: onSpent });
        }
      }}
    >
      Start quiz
    </Button>
  );
}

function QuizStatus({ text }: { text: string }) {
  return (
    <p role="status" className="text-sm text-fg-muted">
      {text}
    </p>
  );
}
