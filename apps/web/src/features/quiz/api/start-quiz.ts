import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Quiz } from "@/types/api";

import { QUIZZES_KEY } from "./get-quizzes";

type StartQuizInput = {
  documentId: string;
  data: {
    model: string;
    conversation_id: string | null;
    prompt: string | null;
  };
};

export function startQuiz({ documentId, data }: StartQuizInput): Promise<Quiz> {
  return api.post(`/documents/${documentId}/quizzes`, data);
}

type UseStartQuizOptions = {
  mutationConfig?: Omit<MutationConfig<typeof startQuiz>, "onSettled">;
};

export function useStartQuiz({ mutationConfig }: UseStartQuizOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation({
    ...mutationConfig,
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUIZZES_KEY }),
    mutationFn: startQuiz,
  });
}
