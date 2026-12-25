import { type InfiniteData, infiniteQueryOptions, useInfiniteQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { Message } from "@/types/api";

export const MESSAGE_PAGE_SIZE = 10;
export const MESSAGES_QUERY_KEY = ["messages"] as const;

export function getMessages(conversationId: string, before: string | null): Promise<Message[]> {
  const messagesPath = `/conversations/${conversationId}/messages`;
  if (before === null) {
    return api.get(messagesPath);
  }
  return api.get(`${messagesPath}?before=${before}`);
}

export function getMessagesQueryOptions(conversationId: string) {
  return infiniteQueryOptions({
    queryKey: [...MESSAGES_QUERY_KEY, conversationId],
    queryFn: ({ pageParam }) => getMessages(conversationId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: findOldestMessageId,
    select: oldestFirst,
  });
}

export function useMessages({ conversationId }: { conversationId: string }) {
  return useInfiniteQuery(getMessagesQueryOptions(conversationId));
}

function findOldestMessageId(page: Message[]) {
  const isLastPage = page.length < MESSAGE_PAGE_SIZE;
  if (isLastPage) {
    return null;
  }
  return page[0].id;
}

function oldestFirst(data: InfiniteData<Message[], string | null>) {
  return [...data.pages].reverse().flat();
}
