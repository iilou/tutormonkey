import { fetchBrowserApi } from "@/lib/api/client";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

async function readBytes(url: string, size: number, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok || !response.body) {
    throw new Error("Document download failed");
  }

  const bytes = new Uint8Array(size);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        if (offset !== size) {
          throw new Error("Document download size changed");
        }
        return bytes;
      }
      if (offset + value.length > size) {
        throw new Error("Document download size changed");
      }
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function downloadDocument(documentId: string, size: number, signal: AbortSignal) {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES) {
    throw new Error("Document download size is unsupported");
  }
  for (const retry of [false, true]) {
    const attempt = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    const { content_url: url } = await fetchBrowserApi<{ content_url: string }>(
      `/api/documents/${encodeURIComponent(documentId)}/content-url`,
      { signal: attempt },
    );
    try {
      return await readBytes(url, size, attempt);
    } catch (error) {
      if (retry || signal.aborted) {
        throw error;
      }
      // R2 can omit CORS headers on an expired URL. Ask for a fresh URL once.
    }
  }
  throw new Error("Document download failed");
}
