import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

import { getNotesQueryOptions } from "./get-notes";

type UpdateNoteInput = {
  noteId: string;
  data: { title: string; content: string };
};

export function updateNote({ noteId, data }: UpdateNoteInput): Promise<Note> {
  return api.patch(`/notes/${noteId}`, data);
}

type UseUpdateNoteOptions = {
  mutationConfig?: MutationConfig<typeof updateNote>;
};

export function useUpdateNote({ mutationConfig }: UseUpdateNoteOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (note, ...args) => {
      const { queryKey } = getNotesQueryOptions(note.document_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(note, ...args)]);
    },
    ...restConfig,
    mutationFn: updateNote,
  });
}
