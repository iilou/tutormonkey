import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { DocumentMetadata } from "@/types/api";

export function getLibraryDocuments(): Promise<DocumentMetadata[]> {
  return api.get("/documents");
}

export function getLibraryDocumentsQueryOptions() {
  return queryOptions({
    queryKey: ["documents"],
    queryFn: getLibraryDocuments,
  });
}

export function useLibraryDocuments() {
  return useQuery(getLibraryDocumentsQueryOptions());
}
