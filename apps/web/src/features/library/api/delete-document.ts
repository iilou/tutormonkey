import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getDocumentsQueryOptions } from "./get-documents";

export const DELETE_FAILED = "Deletion didn’t finish. Try again.";

export function deleteDocument(documentId: string): Promise<void> {
  return api.delete(`/documents/${documentId}`);
}

type UseDeleteDocumentOptions = {
  mutationConfig?: MutationConfig<typeof deleteDocument>;
};

export function useDeleteDocument({ mutationConfig }: UseDeleteDocumentOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: getDocumentsQueryOptions().queryKey });
      onSuccess?.(...args);
    },
    ...restConfig,
    mutationFn: deleteDocument,
  });
}
