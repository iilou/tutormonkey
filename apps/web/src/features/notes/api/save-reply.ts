import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

import { getNotesQueryOptions } from "./get-notes";

type SaveReplyInput = {
  messageId: string;
  openDocumentId: string;
  openPage: number;
};

export function saveReply({ messageId, openDocumentId, openPage }: SaveReplyInput): Promise<Note> {
  return api.post(`/messages/${messageId}/note`, { open_document_id: openDocumentId, open_page: openPage });
}

type UseSaveReplyOptions = {
  mutationConfig?: MutationConfig<typeof saveReply>;
};

export function useSaveReply({ mutationConfig }: UseSaveReplyOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (note, ...args) => {
      const { queryKey } = getNotesQueryOptions(note.document_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(note, ...args)]);
    },
    ...restConfig,
    mutationFn: saveReply,
  });
}
