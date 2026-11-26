"use client";

import { useEffect } from "react";

import { fetchBrowserApi } from "@/lib/api/client";
import { ApiError } from "@/lib/api/http";

const POLL_INTERVAL_MS = 5000;

export function useIndexPolling<T>(path: `/api/${string}`, enabled: boolean, onUpdate: (value: T) => void) {
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await fetchBrowserApi<T>(path, { signal: controller.signal });
        if (!controller.signal.aborted) onUpdate(data);
      } catch (error) {
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) return;
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, POLL_INTERVAL_MS);
    }
    timer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, enabled, onUpdate]);
}
