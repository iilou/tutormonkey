import { api } from "@/lib/api-client";

export async function getContentUrl(documentId: string, signal: AbortSignal): Promise<string> {
  const response = await api.get<{ content_url: string }>(`/documents/${documentId}/content-url`, { signal });
  return response.content_url;
}
