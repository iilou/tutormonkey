import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

import { getNotesQueryOptions } from "./get-notes";

type LinkPageInput = {
  noteId: string;
  documentId: string;
  page: number;
};

export function linkPage({ noteId, documentId, page }: LinkPageInput): Promise<Note> {
  return api.post(`/notes/${noteId}/page-links`, { document_id: documentId, page });
}

type UseLinkPageOptions = {
  mutationConfig?: MutationConfig<typeof linkPage>;
};

export function useLinkPage({ mutationConfig }: UseLinkPageOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (note, ...args) => {
      const { queryKey } = getNotesQueryOptions(note.course_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(note, ...args)]);
    },
    ...restConfig,
    mutationFn: linkPage,
  });
}
