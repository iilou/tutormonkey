import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Conversation } from "@/types/api";

import { getConversationsQueryOptions } from "./get-conversations";

export const conversationTitleSchema = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(255, "Use at most 255 characters."),
});

export type ConversationTitleInput = z.infer<typeof conversationTitleSchema>;

type CreateConversationInput = {
  data: ConversationTitleInput;
};

export function createConversation({ data }: CreateConversationInput): Promise<Conversation> {
  return api.post("/conversations", data);
}

type UseCreateConversationOptions = {
  mutationConfig?: MutationConfig<typeof createConversation>;
};

export function useCreateConversation({ mutationConfig }: UseCreateConversationOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (conversation, ...args) => {
      const { queryKey } = getConversationsQueryOptions();
      queryClient.setQueryData(queryKey, (conversations) => conversations && [conversation, ...conversations]);
      queryClient.invalidateQueries({ queryKey });
      onSuccess?.(conversation, ...args);
    },
    ...restConfig,
    mutationFn: createConversation,
  });
}
