import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getAnnotationsQueryOptions } from "./get-annotations";

type DeleteAnnotationInput = {
  documentId: string;
  annotationId: string;
};

export function deleteAnnotation({ annotationId }: DeleteAnnotationInput): Promise<void> {
  return api.delete(`/annotations/${annotationId}`);
}

type UseDeleteAnnotationOptions = {
  mutationConfig?: MutationConfig<typeof deleteAnnotation>;
};

export function useDeleteAnnotation({ mutationConfig }: UseDeleteAnnotationOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (result, input, ...args) => {
      queryClient.invalidateQueries({ queryKey: getAnnotationsQueryOptions(input.documentId).queryKey });
      onSuccess?.(result, input, ...args);
    },
    ...restConfig,
    mutationFn: deleteAnnotation,
  });
}
