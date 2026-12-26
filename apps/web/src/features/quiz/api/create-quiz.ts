import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";

import { api, ApiError } from "@/lib/api-client";
import { notifyError } from "@/lib/notifications";
import type { Quiz } from "@/types/api";
import { errorMessage } from "@/utils/error-message";

import { QUIZZES_KEY } from "./get-quizzes";

const CREATE_QUIZ_KEY = ["create-quiz"];
const LASTING_REFUSALS = [404, 409, 422];

type CreateQuizInput = {
  messageId: string;
  model: string;
};

export function createQuiz({ messageId, model }: CreateQuizInput): Promise<Quiz> {
  return api.put(`/messages/${messageId}/quiz`, { model });
}

export function useCreateQuiz() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: CREATE_QUIZ_KEY,
    mutationFn: createQuiz,
    meta: { showsErrorInForm: true },
    onError: (error) => {
      if (!isLastingRefusal(error)) {
        notifyError(errorMessage(error));
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: QUIZZES_KEY }),
  });
}

export function useQuizCreation(messageId: string) {
  const attempts = useMutationState({
    filters: {
      mutationKey: CREATE_QUIZ_KEY,
      predicate: ({ state }) => (state.variables as CreateQuizInput | undefined)?.messageId === messageId,
    },
    select: ({ state }) => ({ isPending: state.status === "pending", error: state.error }),
  });
  const latest = attempts.at(-1);
  let refusal = "";
  if (latest?.error && isLastingRefusal(latest.error)) {
    refusal = errorMessage(latest.error);
  }
  return { isPending: latest?.isPending ?? false, refusal };
}

function isLastingRefusal(error: Error) {
  return error instanceof ApiError && LASTING_REFUSALS.includes(error.status);
}
