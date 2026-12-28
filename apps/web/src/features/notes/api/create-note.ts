import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

import { getNotesQueryOptions } from "./get-notes";

type CreateNoteInput = {
  documentId: string;
  data: { page: number; title: string; content: string };
};

export function createNote({ documentId, data }: CreateNoteInput): Promise<Note> {
  return api.post(`/documents/${documentId}/notes`, data);
}

type UseCreateNoteOptions = {
  mutationConfig?: MutationConfig<typeof createNote>;
};

export function useCreateNote({ mutationConfig }: UseCreateNoteOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (note, ...args) => {
      const { queryKey } = getNotesQueryOptions(note.document_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(note, ...args)]);
    },
    ...restConfig,
    mutationFn: createNote,
  });
}
