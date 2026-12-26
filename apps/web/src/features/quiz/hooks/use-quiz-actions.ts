import type { ChatModel, Quiz } from "@/types/api";

import { useAnswerQuestion } from "../api/answer-question";
import { useNextQuestion } from "../api/next-question";
import { useSkipQuestion } from "../api/skip-question";

export function useQuizActions(quiz: Quiz, model: ChatModel | undefined, onSpent: () => void) {
  const answer = useAnswerQuestion();
  const skip = useSkipQuestion();
  const next = useNextQuestion();

  let progress = "";
  if (answer.isPending) {
    progress = "Checking your answer…";
  } else if (skip.isPending || next.isPending) {
    progress = "Writing a question…";
  }

  function sendAnswer(questionId: string, text: string | null) {
    if (model) {
      answer.mutate({ quizId: quiz.id, questionId, data: { model: model.id, answer: text } }, { onSettled: onSpent });
    }
  }

  function askNext() {
    if (model) {
      next.mutate({ quizId: quiz.id, model: model.id }, { onSettled: onSpent });
    }
  }

  function skipQuestion(questionId: string) {
    skip.mutate({ quizId: quiz.id, questionId }, { onSuccess: askNext });
  }

  return { progress, isBusy: progress !== "", sendAnswer, askNext, skipQuestion };
}
