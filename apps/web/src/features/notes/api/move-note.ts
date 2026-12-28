import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { Note } from "@/types/api";

import { moveInOutline, type Place } from "../utils/outline";
import { getNotesQueryOptions } from "./get-notes";

type MoveNoteInput = {
  courseId: string;
  noteId: string;
  place: Place;
};

export function moveNote({ noteId, place }: MoveNoteInput): Promise<Note> {
  return api.put(`/notes/${noteId}/place`, { parent_id: place.parentId, before_id: place.beforeId });
}

export function useMoveNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: moveNote,
    onMutate: async ({ courseId, noteId, place }) => {
      const { queryKey } = getNotesQueryOptions(courseId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (notes) => notes && moveInOutline(notes, noteId, place));
      return { previous };
    },
    onError: (_error, { courseId }, context) => {
      queryClient.setQueryData(getNotesQueryOptions(courseId).queryKey, context?.previous);
    },
    onSettled: (_note, _error, { courseId }) => queryClient.invalidateQueries(getNotesQueryOptions(courseId)),
  });
}
