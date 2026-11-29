import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Conversation } from "@/types/api";

export function getConversations(documentId: string): Promise<Conversation[]> {
  return api.get(`/documents/${documentId}/conversations`);
}

export function getConversationsQueryOptions(documentId: string) {
  return queryOptions({
    queryKey: ["conversations", documentId],
    queryFn: () => getConversations(documentId),
  });
}

type UseConversationsOptions = {
  documentId: string;
  queryConfig?: QueryConfig<typeof getConversationsQueryOptions>;
};

export function useConversations({ documentId, queryConfig }: UseConversationsOptions) {
  return useQuery({ ...getConversationsQueryOptions(documentId), ...queryConfig });
}
