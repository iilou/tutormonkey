import type { QueryClient } from "@tanstack/react-query";

import { readSavedFile, saveFile } from "@/lib/saved-files";

import { getContentUrlQueryOptions } from "./get-content-url";

const STALLED_AFTER_MS = 30_000;

type DownloadOptions = {
  queryClient: QueryClient;
  documentId: string;
  size: number;
  signal: AbortSignal;
};

export async function downloadDocument({ queryClient, documentId, size, signal }: DownloadOptions) {
  const saved = await readSavedFile(documentId, size);
  if (saved) {
    return saved;
  }
  signal.throwIfAborted();

  const contentUrlOptions = getContentUrlQueryOptions(documentId);
  const url = await queryClient.fetchQuery(contentUrlOptions);
  const stall = new AbortController();
  let stallTimer = setTimeout(() => stall.abort(), STALLED_AFTER_MS);

  function restartStallTimer() {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => stall.abort(), STALLED_AFTER_MS);
  }

  try {
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, stall.signal]),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok || !response.body) {
      queryClient.removeQueries({ queryKey: contentUrlOptions.queryKey });
      throw new Error("The document couldn't be downloaded.");
    }
    const bytes = await readBytes(response.body, size, restartStallTimer);
    void saveFile(documentId, bytes);
    return bytes;
  } finally {
    clearTimeout(stallTimer);
  }
}

async function readBytes(body: ReadableStream<Uint8Array<ArrayBuffer>>, size: number, onProgress: () => void) {
  const bytes = new Uint8Array(size);
  const reader = body.getReader();
  let received = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    onProgress();
    if (received + part.value.length > size) {
      await reader.cancel();
      throw wrongSize();
    }
    bytes.set(part.value, received);
    received += part.value.length;
  }
  if (received !== size) {
    throw wrongSize();
  }
  return bytes;
}

function wrongSize() {
  return new Error("The downloaded document has the wrong size.");
}
