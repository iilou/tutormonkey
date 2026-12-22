import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";

import { QUIZZES_KEY } from "./get-quizzes";

type SkipQuestionInput = {
  quizId: string;
  questionId: string;
};

export function skipQuestion({ quizId, questionId }: SkipQuestionInput): Promise<void> {
  return api.post(`/quizzes/${quizId}/questions/${questionId}/skip`);
}

export function useSkipQuestion() {
  const queryClient = useQueryClient();

  return useMutation({
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUIZZES_KEY }),
    mutationFn: skipQuestion,
  });
}
