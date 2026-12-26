import { type RefObject, useEffect, useRef } from "react";

import type { Quiz } from "@/types/api";

const NEXT_CONTROL = "input:enabled, textarea:enabled, button[data-next]:enabled";

export function useCardFocus(card: RefObject<HTMLElement | null>, quiz: Quiz, isBusy: boolean) {
  const isFollowing = useRef(false);

  useEffect(() => {
    if (isBusy || !isFollowing.current) {
      return;
    }
    const focused = document.activeElement;
    const isFocusLost = focused === null || focused === document.body || focused.matches(":disabled");
    if (isFocusLost) {
      const target = card.current?.querySelector<HTMLElement>(NEXT_CONTROL) ?? card.current;
      target?.focus({ preventScroll: true });
      return;
    }
    isFollowing.current = card.current?.contains(focused) ?? false;
  }, [card, quiz, isBusy]);

  return () => {
    isFollowing.current = true;
  };
}
