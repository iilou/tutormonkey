import { useCallback, useState } from "react";

export function useIsWide(minWidth: number) {
  const [isWide, setIsWide] = useState(false);
  const measure = useCallback(
    (element: HTMLElement | null) => {
      if (!element) {
        return;
      }
      const readWidth = () => setIsWide(element.clientWidth >= minWidth);
      readWidth();
      const observer = new ResizeObserver(readWidth);
      observer.observe(element);
      return () => observer.disconnect();
    },
    [minWidth],
  );
  return [isWide, measure] as const;
}
