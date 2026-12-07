import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Conversation } from "@/types/api";

import type { ConversationTitleInput } from "./create-conversation";
import { getConversationsQueryOptions } from "./get-conversations";

type RenameConversationInput = {
  conversationId: string;
  data: ConversationTitleInput;
};

export function renameConversation({ conversationId, data }: RenameConversationInput): Promise<Conversation> {
  return api.patch(`/conversations/${conversationId}`, data);
}

type UseRenameConversationOptions = {
  mutationConfig?: MutationConfig<typeof renameConversation>;
};

export function useRenameConversation({ mutationConfig }: UseRenameConversationOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (conversation, ...args) => {
      queryClient.invalidateQueries({ queryKey: getConversationsQueryOptions().queryKey });
      onSuccess?.(conversation, ...args);
    },
    ...restConfig,
    mutationFn: renameConversation,
  });
}
