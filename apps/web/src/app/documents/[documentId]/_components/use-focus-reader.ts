import { type RefObject, useEffect } from "react";

const READER_SCROLL = "[data-reader-scroll]";

export function useFocusReader(readerColumn: RefObject<HTMLElement | null>, focusOnLoadKey: string | null) {
  function focusReader() {
    readerColumn.current?.querySelector<HTMLElement>(READER_SCROLL)?.focus({ preventScroll: true });
  }

  useEffect(() => {
    const column = readerColumn.current;
    if (!column || focusOnLoadKey === null) {
      return;
    }

    function focusIfNothingElseHasFocus() {
      const scrollArea = column?.querySelector<HTMLElement>(READER_SCROLL);
      if (!scrollArea) {
        return false;
      }
      const isFocusFree = document.activeElement === null || document.activeElement === document.body;
      if (isFocusFree) {
        scrollArea.focus({ preventScroll: true });
      }
      return true;
    }

    if (focusIfNothingElseHasFocus()) {
      return;
    }
    const observer = new MutationObserver(() => {
      if (focusIfNothingElseHasFocus()) {
        observer.disconnect();
      }
    });
    observer.observe(column, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [readerColumn, focusOnLoadKey]);

  return focusReader;
}
