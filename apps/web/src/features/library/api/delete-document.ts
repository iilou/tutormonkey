import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getCoursesQueryOptions } from "./get-courses";
import { getDocumentsQueryOptions } from "./get-documents";

type DeleteDocumentInput = {
  documentId: string;
  confirmEmptied: boolean;
};

export function deleteDocument({ documentId, confirmEmptied }: DeleteDocumentInput): Promise<void> {
  return api.delete(`/documents/${documentId}?confirm_emptied=${confirmEmptied}`);
}

type UseDeleteDocumentOptions = {
  mutationConfig?: MutationConfig<typeof deleteDocument>;
};

export function useDeleteDocument({ mutationConfig }: UseDeleteDocumentOptions = {}) {
  const queryClient = useQueryClient();
  const { onSettled, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSettled: (...args) => {
      queryClient.invalidateQueries({ queryKey: getDocumentsQueryOptions().queryKey });
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onSettled?.(...args);
    },
    ...restConfig,
    mutationFn: deleteDocument,
  });
}
