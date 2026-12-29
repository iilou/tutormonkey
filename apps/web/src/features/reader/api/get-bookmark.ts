import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { Bookmark } from "@/types/api";

export function getBookmark(documentId: string): Promise<Bookmark | null> {
  return api.get(`/documents/${documentId}/bookmark`);
}

export function getBookmarkQueryOptions(documentId: string) {
  return queryOptions({
    queryKey: ["documents", documentId, "bookmark"],
    queryFn: () => getBookmark(documentId),
  });
}

export function useBookmark(documentId: string) {
  return useQuery(getBookmarkQueryOptions(documentId));
}
