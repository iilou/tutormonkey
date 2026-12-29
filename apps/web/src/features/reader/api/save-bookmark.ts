import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { Bookmark } from "@/types/api";

import { getBookmarkQueryOptions } from "./get-bookmark";

type SaveBookmarkInput = { documentId: string; bookmark: Bookmark };

export function saveBookmark({ documentId, bookmark }: SaveBookmarkInput): Promise<Bookmark> {
  return api.put(`/documents/${documentId}/bookmark`, bookmark);
}

export function useSaveBookmark() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: saveBookmark,
    onSuccess: (saved, { documentId }) => {
      queryClient.setQueryData(getBookmarkQueryOptions(documentId).queryKey, saved);
    },
  });
}
