import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Annotation } from "@/types/api";

import { getAnnotationsQueryOptions } from "./get-annotations";

type SaveReplyInput = {
  messageId: string;
  openDocumentId: string;
  openPage: number;
};

export function saveReply({ messageId, openDocumentId, openPage }: SaveReplyInput): Promise<Annotation> {
  return api.post(`/messages/${messageId}/annotation`, { open_document_id: openDocumentId, open_page: openPage });
}

type UseSaveReplyOptions = {
  mutationConfig?: MutationConfig<typeof saveReply>;
};

export function useSaveReply({ mutationConfig }: UseSaveReplyOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (annotation, ...args) => {
      const { queryKey } = getAnnotationsQueryOptions(annotation.document_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(annotation, ...args)]);
    },
    ...restConfig,
    mutationFn: saveReply,
  });
}
