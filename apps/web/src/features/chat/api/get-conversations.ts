import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Conversation } from "@/types/api";

export function getConversations(): Promise<Conversation[]> {
  return api.get("/conversations");
}

export function getConversationsQueryOptions() {
  return queryOptions({
    queryKey: ["conversations"],
    queryFn: getConversations,
  });
}

type UseConversationsOptions = {
  queryConfig?: QueryConfig<typeof getConversationsQueryOptions>;
};

export function useConversations({ queryConfig }: UseConversationsOptions = {}) {
  return useQuery({ ...getConversationsQueryOptions(), ...queryConfig });
}
