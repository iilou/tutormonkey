import "server-only";

import type { DocumentMetadata } from "@/features/library/types";
import { fetchServerApi } from "@/lib/api/server";

export function fetchContentUrl(documentId: string, accessToken: string, signal: AbortSignal) {
  return fetchServerApi<{ content_url: string }>(
    `/documents/${encodeURIComponent(documentId)}/content-url`,
    { accessToken, signal },
  );
}

export function saveReadingPosition(
  documentId: string, accessToken: string, position: unknown, signal: AbortSignal,
) {
  return fetchServerApi<DocumentMetadata>(
    `/documents/${encodeURIComponent(documentId)}/reading-position`,
    {
      accessToken, signal, method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(position),
    },
  );
}
