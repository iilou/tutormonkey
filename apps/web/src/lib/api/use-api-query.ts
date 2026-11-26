"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchBrowserApi } from "@/lib/api/client";

type Query<T> =
  | { status: "loading" | "error"; data?: T }
  | { status: "ready"; data: T };

export function useApiQuery<T>(path: `/api/${string}`) {
  const [snapshot, setSnapshot] = useState<{ path: typeof path; attempt: number; result: Query<T> }>();
  const [attempt, setAttempt] = useState(0);
  const previous = snapshot?.path === path ? snapshot : undefined;
  const result: Query<T> = previous?.attempt === attempt
    ? previous.result
    : { status: "loading", data: previous?.result.data };
  const refresh = useCallback(() => setAttempt((current) => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBrowserApi<T>(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setSnapshot({ path, attempt, result: { status: "ready", data } });
      },
      () => {
        if (!controller.signal.aborted) {
          setSnapshot((current) => ({
            path, attempt, result: { status: "error", data: current?.path === path ? current.result.data : undefined },
          }));
        }
      },
    );
    return () => controller.abort();
  }, [path, attempt]);

  return {
    result,
    refresh,
    update: (change: (data: T) => T) => setSnapshot((current) =>
      current?.path === path && current.attempt === attempt && current.result.status === "ready"
        ? { path, attempt, result: { status: "ready", data: change(current.result.data) } }
        : current),
  };
}
