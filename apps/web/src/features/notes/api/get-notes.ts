import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Note } from "@/types/api";

export function getNotes(documentId: string): Promise<Note[]> {
  return api.get(`/documents/${documentId}/notes`);
}

export function getNotesQueryOptions(documentId: string) {
  return queryOptions({
    queryKey: ["notes", documentId],
    queryFn: () => getNotes(documentId),
  });
}

type UseNotesOptions = {
  documentId: string;
  queryConfig?: QueryConfig<typeof getNotesQueryOptions>;
};

export function useNotes({ documentId, queryConfig }: UseNotesOptions) {
  return useQuery({ ...getNotesQueryOptions(documentId), ...queryConfig });
}
