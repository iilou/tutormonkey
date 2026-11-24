import "server-only";

import { fetchServerApi } from "@/lib/api/server";

export function fetchContentUrl(documentId: string, accessToken: string, signal: AbortSignal) {
  return fetchServerApi<{ content_url: string }>(
    `/documents/${encodeURIComponent(documentId)}/content-url`,
    { accessToken, signal },
  );
}
