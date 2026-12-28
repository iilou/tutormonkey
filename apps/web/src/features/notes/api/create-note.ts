import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { MutationConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

import { getNotesQueryOptions } from "./get-notes";

type CreateNoteInput = {
  courseId: string;
  data: { title: string; content: string; parent_id: string | null; after_id: string | null };
};

export function createNote({ courseId, data }: CreateNoteInput): Promise<Note> {
  return api.post(`/courses/${courseId}/notes`, data);
}

type UseCreateNoteOptions = {
  mutationConfig?: MutationConfig<typeof createNote>;
};

export function useCreateNote({ mutationConfig }: UseCreateNoteOptions = {}) {
  const queryClient = useQueryClient();
  const { onSuccess, ...restConfig } = mutationConfig ?? {};

  return useMutation({
    onSuccess: async (note, ...args) => {
      const { queryKey } = getNotesQueryOptions(note.course_id);
      await Promise.all([queryClient.invalidateQueries({ queryKey }), onSuccess?.(note, ...args)]);
    },
    ...restConfig,
    mutationFn: createNote,
  });
}
