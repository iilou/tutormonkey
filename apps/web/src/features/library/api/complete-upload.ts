import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { DocumentMetadata } from "@/types/api";

import { getCoursesQueryOptions } from "./get-courses";
import { getDocumentsQueryOptions } from "./get-documents";

export function completeUpload(documentId: string): Promise<DocumentMetadata> {
  return api.post(`/documents/${documentId}/complete`);
}

type UseCompleteUploadOptions = {
  mutationConfig?: MutationConfig<typeof completeUpload>;
};

export function useCompleteUpload({ mutationConfig }: UseCompleteUploadOptions = {}) {
  const queryClient = useQueryClient();
  const { onSettled, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSettled: (...args) => {
      queryClient.invalidateQueries({ queryKey: getDocumentsQueryOptions().queryKey });
      queryClient.invalidateQueries({ queryKey: getCoursesQueryOptions().queryKey });
      onSettled?.(...args);
    },
    ...restConfig,
    mutationFn: completeUpload,
  });
}
