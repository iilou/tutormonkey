import "server-only";

import type { Annotation } from "./types";
import { fetchServerApi } from "@/lib/api/server";

const collection = (id: string) => `/documents/${encodeURIComponent(id)}/annotations` as const;

export function fetchAnnotations(documentId: string, accessToken: string, signal?: AbortSignal) {
  return fetchServerApi<Annotation[]>(collection(documentId), { accessToken, signal });
}

export function saveAnnotation(documentId: string, messageId: string, accessToken: string) {
  return fetchServerApi<Annotation>(collection(documentId), {
    accessToken,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message_id: messageId }),
  });
}

export function deleteAnnotation(annotationId: string, accessToken: string) {
  return fetchServerApi<void>(`/annotations/${encodeURIComponent(annotationId)}`, {
    accessToken, method: "DELETE",
  });
}
