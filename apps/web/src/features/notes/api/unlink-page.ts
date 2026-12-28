import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/lib/api-client";

import { getNotesQueryOptions } from "./get-notes";

type UnlinkPageInput = {
  courseId: string;
  noteId: string;
  linkId: string;
};

export function unlinkPage({ noteId, linkId }: UnlinkPageInput): Promise<void> {
  return api.delete(`/notes/${noteId}/page-links/${linkId}`);
}

export function useUnlinkPage() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: unlinkPage,
    onSuccess: (_result, { courseId }) => queryClient.invalidateQueries(getNotesQueryOptions(courseId)),
  });
}
