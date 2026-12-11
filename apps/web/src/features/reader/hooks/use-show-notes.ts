"use client";

import { useCallback, useState } from "react";

const STORAGE_KEY = "tutormonkey:slide-notes";

export function useShowNotes() {
  const [isShown, setIsShown] = useState(readStoredChoice);

  const changeShown = useCallback((shown: boolean) => {
    setIsShown(shown);
    try {
      localStorage.setItem(STORAGE_KEY, shown ? "shown" : "hidden");
    } catch {
      return;
    }
  }, []);

  return [isShown, changeShown] as const;
}

function readStoredChoice() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "hidden";
  } catch {
    return true;
  }
}
