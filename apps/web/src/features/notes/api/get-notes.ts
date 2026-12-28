import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

export function getNotes(courseId: string): Promise<Note[]> {
  return api.get(`/courses/${courseId}/notes`);
}

export function getNotesQueryOptions(courseId: string) {
  return queryOptions({
    queryKey: ["notes", courseId],
    queryFn: () => getNotes(courseId),
  });
}

type UseNotesOptions = {
  courseId: string;
  queryConfig?: QueryConfig<typeof getNotesQueryOptions>;
};

export function useNotes({ courseId, queryConfig }: UseNotesOptions) {
  return useQuery({ ...getNotesQueryOptions(courseId), ...queryConfig });
}
