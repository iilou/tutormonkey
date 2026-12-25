import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Annotation } from "@/types/api";

import { getAnnotationsQueryOptions } from "./get-annotations";

type CreateAnnotationInput = {
  documentId: string;
  data: { page: number; title: string; content: string };
};

export function createAnnotation({ documentId, data }: CreateAnnotationInput): Promise<Annotation> {
  return api.post(`/documents/${documentId}/annotations`, data);
}

type UseCreateAnnotationOptions = {
  mutationConfig?: MutationConfig<typeof createAnnotation>;
};

export function useCreateAnnotation({ mutationConfig }: UseCreateAnnotationOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (annotation, ...args) => {
      const { queryKey } = getAnnotationsQueryOptions(annotation.document_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(annotation, ...args)]);
    },
    ...restConfig,
    mutationFn: createAnnotation,
  });
}
