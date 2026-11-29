import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { DocumentMetadata } from "@/types/api";

import { isIndexing } from "./get-documents";

const POLL_WHILE_INDEXING_MS = 5000;

export function getDocument(documentId: string): Promise<DocumentMetadata> {
  return api.get(`/documents/${documentId}`);
}

export function getDocumentQueryOptions(documentId: string) {
  return queryOptions({
    queryKey: ["documents", documentId],
    queryFn: () => getDocument(documentId),
    refetchInterval: (query) => {
      const document = query.state.data;
      return document && isIndexing(document) ? POLL_WHILE_INDEXING_MS : false;
    },
  });
}

type UseDocumentOptions = {
  documentId: string;
  queryConfig?: QueryConfig<typeof getDocumentQueryOptions>;
};

export function useDocument({ documentId, queryConfig }: UseDocumentOptions) {
  return useQuery({ ...getDocumentQueryOptions(documentId), ...queryConfig });
}
