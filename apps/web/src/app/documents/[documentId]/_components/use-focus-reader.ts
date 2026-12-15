import { type RefObject, useEffect } from "react";

const READER_SCROLL = "[data-reader-scroll]";
const FOCUSABLE = "a[href], button, input, textarea, select, [tabindex], [contenteditable='true']";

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

  useEffect(() => {
    const column = readerColumn.current;
    if (!column) {
      return;
    }

    function focusOnPlainClick(event: MouseEvent) {
      if (!(event.target instanceof Element)) {
        return;
      }
      const focusable = event.target.closest(FOCUSABLE);
      const isOnFocusable = focusable !== null && column?.contains(focusable);
      const isSelectingText = window.getSelection()?.isCollapsed === false;
      if (isOnFocusable || isSelectingText) {
        return;
      }
      column?.querySelector<HTMLElement>(READER_SCROLL)?.focus({ preventScroll: true });
    }

    column.addEventListener("click", focusOnPlainClick);
    return () => column.removeEventListener("click", focusOnPlainClick);
  }, [readerColumn]);

  return focusReader;
}
