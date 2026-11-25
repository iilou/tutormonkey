import { requestJson, requestResponse } from "@/lib/api/http";

function browserRequest(path: `/api/${string}`, init: RequestInit) {
  const base = "https://tutormonkey.invalid";
  const url = new URL(path, base);
  if (url.origin !== base || !url.pathname.startsWith("/api/")) {
    throw new TypeError("Expected a same-origin Route Handler path");
  }

  const headers = new Headers(init.headers);
  headers.delete("Authorization");
  return {
    path: url.pathname + url.search,
    init: { ...init, headers, credentials: "same-origin", mode: "same-origin" } satisfies RequestInit,
  };
}

export function fetchBrowserApi<T>(path: `/api/${string}`, init: RequestInit = {}): Promise<T> {
  const request = browserRequest(path, init);
  return requestJson<T>(request.path, request.init);
}

export function fetchBrowserStream(path: `/api/${string}`, init: RequestInit): Promise<Response> {
  const request = browserRequest(path, init);
  request.init.headers.set("Accept", "text/event-stream");
  return requestResponse(request.path, request.init);
}
