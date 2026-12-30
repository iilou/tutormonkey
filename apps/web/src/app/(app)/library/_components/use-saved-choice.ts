"use client";

import { useSyncExternalStore } from "react";

type SavedChoice<Value extends string> = {
  storageKey: string;
  values: readonly Value[];
  fallback: Value;
};

const listeners = new Set<() => void>();
const unsavedChoices = new Map<string, string>();

export function useSavedChoice<Value extends string>({
  storageKey,
  values,
  fallback,
}: SavedChoice<Value>): [Value, (value: Value) => void] {
  const choice = useSyncExternalStore(subscribe, readChoice, () => fallback);

  function readChoice() {
    const saved = readStorage(storageKey);
    return values.find((value) => value === saved) ?? fallback;
  }

  function saveChoice(value: Value) {
    try {
      localStorage.setItem(storageKey, value);
      unsavedChoices.delete(storageKey);
    } catch {
      unsavedChoices.set(storageKey, value);
    }
    listeners.forEach((listener) => listener());
  }

  return [choice, saveChoice];
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readStorage(storageKey: string) {
  const unsaved = unsavedChoices.get(storageKey);
  if (unsaved !== undefined) {
    return unsaved;
  }
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}
