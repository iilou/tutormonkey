import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Quiz } from "@/types/api";

import { QUIZZES_KEY } from "./get-quizzes";

type NextQuestionInput = {
  quizId: string;
  model: string;
};

export function nextQuestion({ quizId, model }: NextQuestionInput): Promise<Quiz> {
  return api.post(`/quizzes/${quizId}/questions`, { model });
}

type UseNextQuestionOptions = {
  mutationConfig?: Omit<MutationConfig<typeof nextQuestion>, "onSettled">;
};

export function useNextQuestion({ mutationConfig }: UseNextQuestionOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationConfig,
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUIZZES_KEY }),
    mutationFn: nextQuestion,
  });
}
