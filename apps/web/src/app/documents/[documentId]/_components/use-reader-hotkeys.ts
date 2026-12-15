import { type RefObject, useEffect, useRef } from "react";

import { isTypingTarget, plainKey } from "@/utils/hotkeys";

type ReaderHotkeyActions = {
  toggleShelf: () => void;
  openChat: () => void;
  refocus: () => void;
  goToNeighbour: (step: -1 | 1) => void;
};

export function useReaderHotkeys(readerColumn: RefObject<HTMLElement | null>, actions: ReaderHotkeyActions) {
  const latestActions = useRef(actions);

  useEffect(() => {
    latestActions.current = actions;
  });

  useEffect(() => {
    const column = readerColumn.current;
    if (!column) {
      return;
    }

    function handleReaderKey(event: KeyboardEvent) {
      const action = readerAction(event, latestActions.current);
      if (!action) {
        return;
      }
      event.preventDefault();
      action();
    }

    function handleRefocusKey(event: KeyboardEvent) {
      const isRefocusKey = event.ctrlKey && event.shiftKey && !event.altKey && event.key.toLowerCase() === "e";
      if (!isRefocusKey) {
        return;
      }
      event.preventDefault();
      latestActions.current.refocus();
    }

    column.addEventListener("keydown", handleReaderKey);
    window.addEventListener("keydown", handleRefocusKey);
    return () => {
      column.removeEventListener("keydown", handleReaderKey);
      window.removeEventListener("keydown", handleRefocusKey);
    };
  }, [readerColumn]);
}

function readerAction(event: KeyboardEvent, actions: ReaderHotkeyActions): (() => void) | null {
  const step = courseStep(event);
  if (step !== null) {
    return () => actions.goToNeighbour(step);
  }
  if (event.repeat) {
    return null;
  }
  const key = plainKey(event);
  if (key === "u") {
    return actions.toggleShelf;
  }
  if (key === "i") {
    return actions.openChat;
  }
  return null;
}

function courseStep(event: KeyboardEvent): -1 | 1 | null {
  const isCtrlOnly = event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
  if (!isCtrlOnly || isTypingTarget(event.target)) {
    return null;
  }
  if (event.key === "ArrowLeft") {
    return -1;
  }
  if (event.key === "ArrowRight") {
    return 1;
  }
  return null;
}
