import { type RefObject, useEffect } from "react";

const LOAD_AHEAD = "200px 0px 0px";

type LoadOlderMessagesOptions = {
  scrollArea: RefObject<HTMLElement | null>;
  topMarker: RefObject<HTMLElement | null>;
  canLoad: boolean;
  loadOlder: () => void;
};

export function useLoadOlderMessages({ scrollArea, topMarker, canLoad, loadOlder }: LoadOlderMessagesOptions) {
  useEffect(() => {
    if (!canLoad || !topMarker.current) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const isNearTop = entries.some((entry) => entry.isIntersecting);
        if (isNearTop) {
          loadOlder();
        }
      },
      { root: scrollArea.current, rootMargin: LOAD_AHEAD },
    );
    observer.observe(topMarker.current);
    return () => observer.disconnect();
  }, [scrollArea, topMarker, canLoad, loadOlder]);
}
