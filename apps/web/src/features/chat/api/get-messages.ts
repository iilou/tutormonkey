import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Message } from "@/types/api";

export function getMessages(conversationId: string): Promise<Message[]> {
  return api.get(`/conversations/${conversationId}/messages`);
}

export function getMessagesQueryOptions(conversationId: string) {
  return queryOptions({
    queryKey: ["messages", conversationId],
    queryFn: () => getMessages(conversationId),
  });
}

type UseMessagesOptions = {
  conversationId: string;
  queryConfig?: QueryConfig<typeof getMessagesQueryOptions>;
};

export function useMessages({ conversationId, queryConfig }: UseMessagesOptions) {
  return useQuery({ ...getMessagesQueryOptions(conversationId), ...queryConfig });
}
