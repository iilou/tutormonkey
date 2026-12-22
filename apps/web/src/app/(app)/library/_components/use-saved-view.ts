"use client";

import { useSyncExternalStore } from "react";

import type { LibraryViewName } from "@/features/library/components/library-toolbar";

const STORAGE_KEY = "library-view";

const listeners = new Set<() => void>();

export function useSavedView(): [LibraryViewName, (view: LibraryViewName) => void] {
  const view = useSyncExternalStore(subscribe, readSavedView, readServerView);

  function saveView(nextView: LibraryViewName) {
    try {
      localStorage.setItem(STORAGE_KEY, nextView);
    } catch {
      return;
    }
    listeners.forEach((listener) => listener());
  }

  return [view, saveView];
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readSavedView(): LibraryViewName {
  const saved = readStorage();
  if (saved === "list" || saved === "stacks") {
    return saved;
  }
  return "shelf";
}

function readStorage() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function readServerView(): LibraryViewName {
  return "shelf";
}
