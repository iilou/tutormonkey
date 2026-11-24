import "server-only";

import { requestJson } from "@/lib/api/http";

type ServerRequest = RequestInit & { accessToken?: string; timeoutMs?: number };

export function fetchServerApi<T>(
  path: `/${string}`,
  { accessToken, timeoutMs = 5000, ...init }: ServerRequest = {},
): Promise<T> {
  const origin = new URL(process.env.TUTORMONKEY_API_URL!);
  const url = new URL(path, origin);
  if (url.origin !== origin.origin) {
    throw new TypeError("Expected a FastAPI path");
  }

  const headers = new Headers(init.headers);
  headers.delete("Authorization");
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return requestJson<T>(url, { ...init, headers, signal });
}
