import { useEffect, useRef } from "react";

export function useFocusAfter<Element extends HTMLElement>(isOpen: boolean) {
  const element = useRef<Element>(null);
  const wasOpen = useRef(isOpen);

  useEffect(() => {
    const hasJustClosed = wasOpen.current && !isOpen;
    wasOpen.current = isOpen;
    if (hasJustClosed) {
      element.current?.focus();
    }
  }, [isOpen]);

  return element;
}
