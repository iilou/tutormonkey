import { getContentUrl } from "./get-content-url";

const DOWNLOAD_TIMEOUT_MS = 30_000;

export async function downloadDocument(documentId: string, size: number, signal: AbortSignal) {
  const attempt = AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]);
  const url = await getContentUrl(documentId, attempt);
  const response = await fetch(url, {
    signal: attempt,
    cache: "no-store",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok) {
    throw new Error("The document couldn't be downloaded.");
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== size) {
    throw new Error("The downloaded document has the wrong size.");
  }
  return bytes;
}
