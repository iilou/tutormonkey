import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";

import { getNotesQueryOptions } from "./get-notes";

type DeleteNoteInput = {
  documentId: string;
  noteId: string;
};

export function deleteNote({ noteId }: DeleteNoteInput): Promise<void> {
  return api.delete(`/notes/${noteId}`);
}

type UseDeleteNoteOptions = {
  mutationConfig?: MutationConfig<typeof deleteNote>;
};

export function useDeleteNote({ mutationConfig }: UseDeleteNoteOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: (result, input, ...args) => {
      queryClient.invalidateQueries({ queryKey: getNotesQueryOptions(input.documentId).queryKey });
      onSuccess?.(result, input, ...args);
    },
    ...restConfig,
    mutationFn: deleteNote,
  });
}
