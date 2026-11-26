"use client";

import { useEffect, useRef, useState } from "react";

import type { DocumentMetadata } from "@/features/library/types";
import { fetchBrowserApi } from "@/lib/api/client";
import type { ReadingPosition } from "@/lib/document-location";

const SAVE_DELAY_MS = 450;
const SOURCE_ORIGIN_KEY = "tutormonkey:source-origin";
// A route change can mount a new reader before the previous one's save finishes.
const writes = new Map<string, Promise<void>>();

async function sendPosition(id: string, body: string) {
  const previous = writes.get(id);
  const request = Promise.resolve(previous).catch(() => {}).then(() =>
    fetchBrowserApi<void>(`/api/documents/${id}/reading-position`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }),
  );
  writes.set(id, request);
  try {
    await request;
  } finally {
    if (writes.get(id) === request) {
      writes.delete(id);
    }
  }
}

function readPending(key: string, fileType: DocumentMetadata["file_type"]): ReadingPosition | null {
  try {
    const raw = sessionStorage.getItem(key);
    const value = raw ? JSON.parse(raw) : null;
    if (fileType === "pdf" && Number.isSafeInteger(value?.page) && value.page >= 1) {
      return { page: value.page };
    }
    if (fileType === "text" && Number.isSafeInteger(value?.offset) && value.offset >= 0) {
      return { offset: value.offset };
    }
  } catch {
    // Browser storage is optional.
  }
  return null;
}

export function useReadingPosition({ id, file_type, reading_position }: DocumentMetadata) {
  const [position, setPosition] = useState(reading_position);
  const [saveFailed, setSaveFailed] = useState(false);
  const controller = useRef<{ queue: (value: ReadingPosition) => void; flush: () => void } | null>(null);

  useEffect(() => {
    const key = `tutormonkey:pending-position:${id}`;
    let pending: ReadingPosition | null = null;
    let saving: ReadingPosition | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    async function save(value: ReadingPosition) {
      saving = value;
      const body = JSON.stringify(value);
      try {
        await sendPosition(id, body);
        if (pending === value) {
          pending = null;
        }
        try {
          if (sessionStorage.getItem(key) === body) {
            sessionStorage.removeItem(key);
          }
        } catch {
          // The database save is independent of browser storage.
        }
        if (!disposed) setSaveFailed(false);
      } catch {
        if (!disposed) setSaveFailed(true);
      } finally {
        if (saving === value) {
          saving = null;
          if (!disposed && pending !== value && timer === undefined) flush();
        }
      }
    }

    function flush() {
      clearTimeout(timer);
      timer = undefined;
      if (pending && pending !== saving && (!saving || disposed)) {
        void save(pending);
      }
    }

    function queue(value: ReadingPosition) {
      pending = value;
      setPosition(value);
      try {
        sessionStorage.setItem(key, JSON.stringify(value));
      } catch {
        // The database save is independent of browser storage.
      }
      clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DELAY_MS);
    }

    controller.current = { queue, flush };
    const cached = readPending(key, file_type);
    if (cached) queue(cached);
    const entry = window.history.state;
    const origin = entry?.[SOURCE_ORIGIN_KEY];
    if (origin?.id === id) {
      const { [SOURCE_ORIGIN_KEY]: removed, ...rest } = entry;
      void removed;
      window.history.replaceState(rest, "");
      if (origin.position) setPosition(origin.position as ReadingPosition);
    }

    function onVisibilityChange() {
      if (document.visibilityState === "hidden") flush();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      controller.current = null;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      flush();
    };
  }, [id, file_type]);

  return {
    position, saveFailed,
    rememberPosition: () => {
      if (!position) return;
      window.history.replaceState({
        ...window.history.state, [SOURCE_ORIGIN_KEY]: { id, position },
      }, "");
    },
    queue: (value: ReadingPosition) => controller.current?.queue(value),
    flush: () => controller.current?.flush(),
  };
}
