import { useSyncExternalStore } from "react";

const SMALL_SCREEN_QUERY = "(width < 64rem)";

export function isSmallScreen() {
  return window.matchMedia(SMALL_SCREEN_QUERY).matches;
}

export function useIsSmallScreen() {
  return useSyncExternalStore(watchScreenSize, isSmallScreen, () => false);
}

function watchScreenSize(onChange: () => void) {
  const query = window.matchMedia(SMALL_SCREEN_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
