import { type RefObject, useEffect, useRef } from "react";

import { plainKey } from "@/utils/hotkeys";

export type ReaderKeyActions = {
  previousPage: () => void;
  nextPage: () => void;
  zoomOut: () => void;
  zoomIn: () => void;
  openFind: () => void;
  close: () => boolean;
};

export function useReaderKeys(target: RefObject<HTMLElement | null>, actions: ReaderKeyActions) {
  const latestActions = useRef(actions);

  useEffect(() => {
    latestActions.current = actions;
  });

  useEffect(() => {
    const element = target.current;
    if (!element) {
      return;
    }

    function handleKey(event: KeyboardEvent) {
      const isEscape = event.key === "Escape" && !event.isComposing;
      if (isEscape) {
        const hasClosedSomething = latestActions.current.close();
        if (hasClosedSomething) {
          event.preventDefault();
        }
        return;
      }
      const action = actionForKey(event, latestActions.current);
      if (!action) {
        return;
      }
      event.preventDefault();
      action();
    }

    element.addEventListener("keydown", handleKey);
    return () => element.removeEventListener("keydown", handleKey);
  }, [target]);
}

function actionForKey(event: KeyboardEvent, actions: ReaderKeyActions): (() => void) | null {
  const key = plainKey(event);
  if (key === ",") {
    return actions.previousPage;
  }
  if (key === ".") {
    return actions.nextPage;
  }
  if (key === "-") {
    return actions.zoomOut;
  }
  if (key === "=") {
    return actions.zoomIn;
  }
  const isFirstFindPress = key === "f" && !event.repeat;
  if (isFirstFindPress) {
    return actions.openFind;
  }
  return null;
}
