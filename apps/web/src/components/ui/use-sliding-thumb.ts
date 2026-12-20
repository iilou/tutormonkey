"use client";

import { useLayoutEffect, useRef, useState } from "react";

const ACTIVE_SELECTOR = "[aria-selected=true],[aria-current=page]";

export type ThumbBox = {
  left: number;
  width: number;
};

export function useSlidingThumb<Element extends HTMLElement>(activeKey: string | undefined) {
  const listRef = useRef<Element>(null);
  const [thumb, setThumb] = useState<ThumbBox | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }

    function measure() {
      const active = list?.querySelector<HTMLElement>(ACTIVE_SELECTOR);
      if (!active) {
        setThumb(null);
        return;
      }
      setThumb({ left: active.offsetLeft, width: active.offsetWidth });
    }

    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [activeKey]);

  return { listRef, thumb };
}
