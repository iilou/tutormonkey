"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { DocumentMetadata, ReadingPosition } from "@/features/library/types";
import { fetchBrowserApi } from "@/lib/api/client";

const SAVE_DELAY_MS = 450;

export function useReadingPosition({ id, file_type, reading_position }: DocumentMetadata) {
  const [position, setPosition] = useState(reading_position);
  const [saveFailed, setSaveFailed] = useState(false);
  const pending = useRef<ReadingPosition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sending = useRef(false);
  const mounted = useRef(false);
  const storageKey = `tutormonkey:pending-position:${id}`;

  const flush = useCallback(async function flush() {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const snapshot = pending.current;
    if (sending.current || !snapshot) {
      return;
    }

    sending.current = true;
    const body = JSON.stringify(snapshot);
    try {
      await fetchBrowserApi<DocumentMetadata>(`/api/documents/${id}/reading-position`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      });
      if (pending.current === snapshot) {
        pending.current = null;
      }
      try {
        if (sessionStorage.getItem(storageKey) === body) {
          sessionStorage.removeItem(storageKey);
        }
      } catch {
        // Position updates still work when browser storage is unavailable.
      }
      if (mounted.current) {
        setSaveFailed(false);
      }
    } catch {
      if (mounted.current) {
        setSaveFailed(true);
      }
    } finally {
      sending.current = false;
      if (pending.current && pending.current !== snapshot && timer.current === null) {
        void flush();
      }
    }
  }, [id, storageKey]);

  const queue = useCallback((next: ReadingPosition) => {
    pending.current = next;
    setPosition(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The database save is independent of browser storage.
    }
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  }, [flush, storageKey]);

  useEffect(() => {
    mounted.current = true;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const cached = JSON.parse(raw);
        if (file_type === "pdf" && Number.isSafeInteger(cached?.page) && cached.page >= 1) {
          queue({ page: cached.page });
        } else if (file_type === "text" && Number.isSafeInteger(cached?.offset) && cached.offset >= 0) {
          queue({ offset: cached.offset });
        }
      }
    } catch {
      // Start from the server position if the pending browser copy is unusable.
    }

    function flushOnExit() {
      void flush();
    }
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        flushOnExit();
      }
    }
    window.addEventListener("pagehide", flushOnExit);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", flushOnExit);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      flushOnExit();
    };
  }, [file_type, flush, queue, storageKey]);

  return { position, queue, flush, saveFailed };
}
