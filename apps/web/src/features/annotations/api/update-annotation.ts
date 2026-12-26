import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Annotation } from "@/types/api";

import { getAnnotationsQueryOptions } from "./get-annotations";

type UpdateAnnotationInput = {
  annotationId: string;
  data: { title: string; content: string };
};

export function updateAnnotation({ annotationId, data }: UpdateAnnotationInput): Promise<Annotation> {
  return api.patch(`/annotations/${annotationId}`, data);
}

type UseUpdateAnnotationOptions = {
  mutationConfig?: MutationConfig<typeof updateAnnotation>;
};

export function useUpdateAnnotation({ mutationConfig }: UseUpdateAnnotationOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (annotation, ...args) => {
      const { queryKey } = getAnnotationsQueryOptions(annotation.document_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(annotation, ...args)]);
    },
    ...restConfig,
    mutationFn: updateAnnotation,
  });
}
