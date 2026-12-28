import type { QueryClient } from "@tanstack/react-query";

import { getContentUrlQueryOptions } from "./get-content-url";

const DOWNLOAD_TIMEOUT_MS = 30_000;

type DownloadOptions = {
  queryClient: QueryClient;
  documentId: string;
  size: number;
  signal: AbortSignal;
};

export async function downloadDocument({ queryClient, documentId, size, signal }: DownloadOptions) {
  const contentUrlOptions = getContentUrlQueryOptions(documentId);
  const url = await queryClient.fetchQuery(contentUrlOptions);
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]),
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) {
    queryClient.removeQueries({ queryKey: contentUrlOptions.queryKey });
    throw new Error("The document couldn't be downloaded.");
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== size) {
    throw new Error("The downloaded document has the wrong size.");
  }
  return bytes;
}
