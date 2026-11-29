import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { DocumentMetadata } from "@/types/api";

const POLL_WHILE_INDEXING_MS = 5000;

export function getDocuments(): Promise<DocumentMetadata[]> {
  return api.get("/documents");
}

export function getDocumentsQueryOptions() {
  return queryOptions({
    queryKey: ["documents"],
    queryFn: getDocuments,
    refetchInterval: (query) => {
      const documents = query.state.data ?? [];
      return documents.some(isIndexing) ? POLL_WHILE_INDEXING_MS : false;
    },
  });
}

type UseDocumentsOptions = {
  queryConfig?: QueryConfig<typeof getDocumentsQueryOptions>;
};

export function useDocuments({ queryConfig }: UseDocumentsOptions = {}) {
  return useQuery({ ...getDocumentsQueryOptions(), ...queryConfig });
}

export function isIndexing(document: DocumentMetadata) {
  return document.index_status === "queued" || document.index_status === "processing";
}
