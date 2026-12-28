import { useState } from "react";

import { type NotesView, notesViewTabId } from "@/features/notes/components/notes-view-switch";

import { DEFAULT_WINDOW_BOX, type WindowBox } from "./window-box";

const STORAGE_KEY = "tutormonkey:notes-window";

const VIEWS: NotesView[] = ["panel", "faded", "solid", "full"];

type SavedWindow = { view: NotesView; viewBeforeFull: NotesView; box: WindowBox };

const DEFAULT_WINDOW: SavedWindow = { view: "panel", viewBeforeFull: "panel", box: DEFAULT_WINDOW_BOX };

export function useNotesWindow() {
  const [saved, setSaved] = useState(readSavedWindow);

  function update(changes: Partial<SavedWindow>) {
    const next = { ...saved, ...changes };
    setSaved(next);
    storeWindow(next);
  }

  function changeView(view: NotesView) {
    if (view === "full" && saved.view !== "full") {
      update({ view, viewBeforeFull: saved.view });
    } else {
      update({ view });
    }
    requestAnimationFrame(() => document.getElementById(notesViewTabId(view))?.focus({ preventScroll: true }));
  }

  function leaveFull() {
    update({ view: saved.viewBeforeFull });
    return saved.viewBeforeFull;
  }

  return { view: saved.view, box: saved.box, changeView, leaveFull, changeBox: (box: WindowBox) => update({ box }) };
}

function readSavedWindow(): SavedWindow {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (isSavedWindow(saved)) {
      return { ...DEFAULT_WINDOW, ...saved };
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

function isSavedWindow(value: unknown): value is Omit<SavedWindow, "viewBeforeFull"> & Partial<SavedWindow> {
  const { view, viewBeforeFull = "panel", box } = (value ?? {}) as Partial<SavedWindow>;
  const isKnownView = VIEWS.some((known) => known === view) && VIEWS.some((known) => known === viewBeforeFull);
  const sizes = [box?.x, box?.y, box?.width, box?.height];
  return isKnownView && sizes.every((size) => Number.isFinite(size));
}
