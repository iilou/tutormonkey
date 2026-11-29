import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getConversationsQueryOptions } from "./get-conversations";

type DeleteConversationInput = {
  documentId: string;
  conversationId: string;
};

export function deleteConversation({ conversationId }: DeleteConversationInput): Promise<void> {
  return api.delete(`/conversations/${conversationId}`);
}

type UseDeleteConversationOptions = {
  mutationConfig?: MutationConfig<typeof deleteConversation>;
};

export function useDeleteConversation({ mutationConfig }: UseDeleteConversationOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (result, input, ...args) => {
      queryClient.invalidateQueries({ queryKey: getConversationsQueryOptions(input.documentId).queryKey });
      onSuccess?.(result, input, ...args);
    },
    ...restConfig,
    mutationFn: deleteConversation,
  });
}
