import { queryOptions, useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api-client";
import type { QueryConfig } from "@/lib/react-query";
import type { Annotation } from "@/types/api";

export function getAnnotations(documentId: string): Promise<Annotation[]> {
  return api.get(`/documents/${documentId}/annotations`);
}

export function getAnnotationsQueryOptions(documentId: string) {
  return queryOptions({
    queryKey: ["annotations", documentId],
    queryFn: () => getAnnotations(documentId),
  });
}

type UseAnnotationsOptions = {
  documentId: string;
  queryConfig?: QueryConfig<typeof getAnnotationsQueryOptions>;
};

export function useAnnotations({ documentId, queryConfig }: UseAnnotationsOptions) {
  return useQuery({ ...getAnnotationsQueryOptions(documentId), ...queryConfig });
}
