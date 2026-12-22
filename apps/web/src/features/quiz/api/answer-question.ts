import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QuizQuestion } from "@/types/api";

import { QUIZZES_KEY } from "./get-quizzes";

type AnswerQuestionInput = {
  quizId: string;
  questionId: string;
  data: { model: string; answer: string | null };
};

export function answerQuestion({ quizId, questionId, data }: AnswerQuestionInput): Promise<QuizQuestion> {
  return api.post(`/quizzes/${quizId}/questions/${questionId}/answer`, data);
}

export function useAnswerQuestion() {
  const queryClient = useQueryClient();

  return useMutation({
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUIZZES_KEY }),
    mutationFn: answerQuestion,
  });
}
