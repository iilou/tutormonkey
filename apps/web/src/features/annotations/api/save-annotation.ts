import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Annotation } from "@/types/api";

import { getAnnotationsQueryOptions } from "./get-annotations";

type SaveAnnotationInput = {
  documentId: string;
  messageId: string;
};

export function saveAnnotation({ documentId, messageId }: SaveAnnotationInput): Promise<Annotation> {
  return api.post(`/documents/${documentId}/annotations`, { message_id: messageId });
}

type UseSaveAnnotationOptions = {
  mutationConfig?: MutationConfig<typeof saveAnnotation>;
};

export function useSaveAnnotation({ mutationConfig }: UseSaveAnnotationOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (annotation, ...args) => {
      queryClient.invalidateQueries({ queryKey: getAnnotationsQueryOptions(annotation.document_id).queryKey });
      onSuccess?.(annotation, ...args);
    },
    ...restConfig,
    mutationFn: saveAnnotation,
  });
}
