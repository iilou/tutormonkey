"use client";

import { useCallback, useEffect, useRef } from "react";

import type { ReadingPosition } from "@/types/api";

import { useSaveReadingPosition } from "../api/save-reading-position";

const SAVE_DELAY_MS = 500;

export function useReadingPosition(documentId: string) {
  const { mutate, isError } = useSaveReadingPosition();
  const unsavedPosition = useRef<ReadingPosition | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const saveNow = useCallback(() => {
    clearTimeout(saveTimer.current);
    const position = unsavedPosition.current;
    if (position) {
      unsavedPosition.current = null;
      mutate({ documentId, position });
    }
  }, [documentId, mutate]);

  const savePosition = useCallback(
    (position: ReadingPosition) => {
      unsavedPosition.current = position;
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(saveNow, SAVE_DELAY_MS);
    },
    [saveNow],
  );

  useEffect(() => {
    function saveWhenHidden() {
      if (document.visibilityState === "hidden") {
        saveNow();
      }
    }
    document.addEventListener("visibilitychange", saveWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", saveWhenHidden);
      saveNow();
    };
  }, [saveNow]);

  return { savePosition, saveFailed: isError };
}
