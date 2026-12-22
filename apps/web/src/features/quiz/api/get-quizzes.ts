import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { Quiz } from "@/types/api";

export const QUIZZES_KEY = ["quizzes"];

export function getQuizzes(conversationId: string): Promise<Quiz[]> {
  return api.get(`/conversations/${conversationId}/quizzes`);
}

export function getQuizzesQueryOptions(conversationId: string | undefined) {
  return queryOptions({
    queryKey: [...QUIZZES_KEY, conversationId],
    queryFn: conversationId ? () => getQuizzes(conversationId) : skipToken,
  });
}

type UseQuizzesOptions = {
  conversationId: string | undefined;
};

export function useQuizzes({ conversationId }: UseQuizzesOptions) {
  return useQuery(getQuizzesQueryOptions(conversationId));
}
