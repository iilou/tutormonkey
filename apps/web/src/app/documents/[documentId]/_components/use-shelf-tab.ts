"use client";

import { useState } from "react";

export type ShelfTab = "Shelf" | "Chapters";

const TAB_STORAGE_KEY = "tutormonkey:shelf-tab";

export function useShelfTab(hasChapters: boolean) {
  const [chosenTab, setChosenTab] = useState<ShelfTab>(readStoredShelfTab);
  let activeTab = chosenTab;
  if (!hasChapters) {
    activeTab = "Shelf";
  }

  function selectTab(tab: ShelfTab) {
    setChosenTab(tab);
    window.sessionStorage.setItem(TAB_STORAGE_KEY, tab);
  }

  return { activeTab, selectTab };
}

function readStoredShelfTab(): ShelfTab {
  const stored = window.sessionStorage.getItem(TAB_STORAGE_KEY);
  if (stored === "Shelf") {
    return "Shelf";
  }
  return "Chapters";
}
