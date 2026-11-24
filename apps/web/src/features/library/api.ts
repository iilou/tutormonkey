import "server-only";

import type { DocumentMetadata, PendingDeletion, UploadAuthorization } from "@/features/library/types";
import { fetchServerApi } from "@/lib/api/server";

export function fetchDocumentMetadata(documentId: string, accessToken: string, signal?: AbortSignal) {
  return fetchServerApi<DocumentMetadata>(
    `/documents/${encodeURIComponent(documentId)}`,
    { accessToken, signal },
  );
}

export function fetchDocuments(accessToken: string) {
  return fetchServerApi<DocumentMetadata[]>("/documents", { accessToken });
}

export function fetchDeletions(accessToken: string) {
  return fetchServerApi<PendingDeletion[]>("/documents/deletions", { accessToken });
}

export function deleteDocument(accessToken: string, documentId: string) {
  return fetchServerApi<void>(`/documents/${encodeURIComponent(documentId)}`, {
    accessToken, method: "DELETE", timeoutMs: 30_000,
  });
}

export function authorizeUpload(accessToken: string, title: string, fileSize: number) {
  return fetchServerApi<UploadAuthorization>("/documents/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, file_size: fileSize }),
    accessToken,
  });
}

export function completeUpload(accessToken: string, documentId: string) {
  return fetchServerApi<DocumentMetadata>(
    `/documents/${encodeURIComponent(documentId)}/complete`,
    { method: "POST", accessToken, timeoutMs: 30_000 },
  );
}
