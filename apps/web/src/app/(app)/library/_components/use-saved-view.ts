"use client";

import { useSyncExternalStore } from "react";

import type { LibraryViewName } from "@/features/library/components/library-toolbar";

const STORAGE_KEY = "library-view";

const listeners = new Set<() => void>();

export function useSavedView(): [LibraryViewName, (view: LibraryViewName) => void] {
  const view = useSyncExternalStore(subscribe, readSavedView, readServerView);

  function saveView(nextView: LibraryViewName) {
    localStorage.setItem(STORAGE_KEY, nextView);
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
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "stacks") {
    return "stacks";
  }
  return "shelf";
}

function readServerView(): LibraryViewName {
  return "shelf";
}
