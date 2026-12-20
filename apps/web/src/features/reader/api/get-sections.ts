import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { DocumentSection } from "@/types/api";

export function getSections(documentId: string): Promise<DocumentSection[]> {
  return api.get(`/documents/${documentId}/sections`);
}

export function getSectionsQueryOptions(documentId: string) {
  return queryOptions({
    queryKey: ["documents", documentId, "sections"],
    queryFn: () => getSections(documentId),
  });
}

export function useSections(documentId: string, { enabled }: { enabled: boolean }) {
  return useQuery({ ...getSectionsQueryOptions(documentId), enabled });
}
