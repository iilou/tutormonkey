import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

import { getNotesQueryOptions } from "./get-notes";

type SaveReplyInput = {
  messageId: string;
  openDocumentId: string;
};

export function saveReply({ messageId, openDocumentId }: SaveReplyInput): Promise<Note> {
  return api.post(`/messages/${messageId}/note`, { open_document_id: openDocumentId });
}

type UseSaveReplyOptions = {
  mutationConfig?: MutationConfig<typeof saveReply>;
};

export function useSaveReply({ mutationConfig }: UseSaveReplyOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (note, ...args) => {
      const { queryKey } = getNotesQueryOptions(note.course_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(note, ...args)]);
    },
    ...restConfig,
    mutationFn: saveReply,
  });
}
