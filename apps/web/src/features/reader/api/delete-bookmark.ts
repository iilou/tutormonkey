import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";

import { getBookmarkQueryOptions } from "./get-bookmark";

export function deleteBookmark(documentId: string): Promise<void> {
  return api.delete(`/documents/${documentId}/bookmark`);
}

export function useDeleteBookmark() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteBookmark,
    onSuccess: (_data, documentId) => {
      queryClient.setQueryData(getBookmarkQueryOptions(documentId).queryKey, null);
    },
  });
}
