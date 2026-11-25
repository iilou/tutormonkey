"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchBrowserApi } from "@/lib/api/client";

type Query<T> =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: T };

export function useApiQuery<T>(path: `/api/${string}`) {
  const [result, setResult] = useState<Query<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBrowserApi<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ status: "ready", data });
      },
      () => {
        if (!controller.signal.aborted) setResult({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [path, attempt]);

  return {
    result,
    refresh,
    update: (change: (data: T) => T) => setResult((current) => current.status === "ready"
      ? { status: "ready", data: change(current.data) } : current),
    retry: () => {
      setResult({ status: "loading" });
      refresh();
    },
  };
}
