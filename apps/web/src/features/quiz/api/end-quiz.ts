import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { Quiz } from "@/types/api";

import { QUIZZES_KEY } from "./get-quizzes";

export function endQuiz({ quizId }: { quizId: string }): Promise<Quiz> {
  return api.post(`/quizzes/${quizId}/end`);
}

export function useEndQuiz() {
  const queryClient = useQueryClient();

  return useMutation({
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUIZZES_KEY }),
    mutationFn: endQuiz,
  });
}
