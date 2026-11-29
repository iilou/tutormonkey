import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { DocumentMetadata } from "@/types/api";

import { getDocumentQueryOptions } from "./get-document";
import { getDocumentsQueryOptions } from "./get-documents";

export function retryIndexing(documentId: string): Promise<DocumentMetadata> {
  return api.post(`/documents/${documentId}/index/retry`);
}

type UseRetryIndexingOptions = {
  mutationConfig?: MutationConfig<typeof retryIndexing>;
};

export function useRetryIndexing({ mutationConfig }: UseRetryIndexingOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (document, ...args) => {
      queryClient.setQueryData(getDocumentQueryOptions(document.id).queryKey, document);
      queryClient.invalidateQueries({ queryKey: getDocumentsQueryOptions().queryKey });
      onSuccess?.(document, ...args);
    },
    ...restConfig,
    mutationFn: retryIndexing,
  });
}
