import { requestJson } from "@/lib/api/http";

export function fetchBrowserApi<T>(path: `/api/${string}`, init: RequestInit = {}): Promise<T> {
  const base = "https://tutormonkey.invalid";
  const url = new URL(path, base);
  if (url.origin !== base || !url.pathname.startsWith("/api/")) {
    throw new TypeError("Expected a same-origin Route Handler path");
  }

  const headers = new Headers(init.headers);
  headers.delete("Authorization");
  return requestJson<T>(url.pathname + url.search, {
    ...init,
    headers,
    credentials: "same-origin",
    mode: "same-origin",
  });
}
