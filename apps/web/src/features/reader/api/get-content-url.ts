import { queryOptions } from "@tanstack/react-query";

import { api } from "@/lib/api-client";

const REQUEST_TIMEOUT_MS = 30_000;
const REUSE_SIGNED_URL_MS = 30_000;

export async function getContentUrl(documentId: string, signal: AbortSignal): Promise<string> {
  const response = await api.get<{ content_url: string }>(`/documents/${documentId}/content-url`, { signal });
  return response.content_url;
}

export function getContentUrlQueryOptions(documentId: string) {
  return queryOptions({
    queryKey: ["documents", documentId, "content-url"],
    queryFn: ({ signal }) =>
      getContentUrl(documentId, AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])),
    staleTime: REUSE_SIGNED_URL_MS,
    gcTime: REUSE_SIGNED_URL_MS,
  });
}
