import { useState } from "react";

import { type NotesView, notesViewTabId } from "@/features/notes/components/notes-view-switch";

import { DEFAULT_WINDOW_BOX, type WindowBox } from "./window-box";

const STORAGE_KEY = "tutormonkey:notes-window";

type SavedWindow = { view: NotesView; box: WindowBox };

const DEFAULT_WINDOW: SavedWindow = { view: "panel", box: DEFAULT_WINDOW_BOX };

export function useNotesWindow() {
  const [saved, setSaved] = useState(readSavedWindow);

  function update(changes: Partial<SavedWindow>) {
    const next = { ...saved, ...changes };
    setSaved(next);
    storeWindow(next);
  }

  function changeView(view: NotesView) {
    update({ view });
    requestAnimationFrame(() => document.getElementById(notesViewTabId(view))?.focus({ preventScroll: true }));
  }

  return { view: saved.view, box: saved.box, changeView, changeBox: (box: WindowBox) => update({ box }) };
}

function readSavedWindow(): SavedWindow {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (isSavedWindow(saved)) {
      return saved;
    }
  } catch {
    return DEFAULT_WINDOW;
  }
  return DEFAULT_WINDOW;
}

function storeWindow(next: SavedWindow) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    return;
  }
}

function isSavedWindow(value: unknown): value is SavedWindow {
  const { view, box } = (value ?? {}) as Partial<SavedWindow>;
  const isKnownView = view === "panel" || view === "faded" || view === "solid";
  const sizes = [box?.x, box?.y, box?.width, box?.height];
  return isKnownView && sizes.every((size) => Number.isFinite(size));
}
