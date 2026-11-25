import "server-only";

import { requestJson, requestResponse } from "@/lib/api/http";

type ServerRequest = RequestInit & { accessToken?: string; timeoutMs?: number };

function serverRequest(
  path: `/${string}`,
  { accessToken, timeoutMs = 5000, ...init }: ServerRequest = {},
) {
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
  return { url, init: { ...init, headers, signal } };
}

export function fetchServerApi<T>(path: `/${string}`, options?: ServerRequest): Promise<T> {
  const { url, init } = serverRequest(path, options);
  return requestJson<T>(url, init);
}

export function fetchServerStream(path: `/${string}`, options: ServerRequest): Promise<Response> {
  const { url, init } = serverRequest(path, options);
  init.headers.set("Accept", "text/event-stream");
  return requestResponse(url, init);
}
