import { type RefObject, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useIsReading } from "./use-is-reading";

type ControlsBarOptions = {
  controls: RefObject<HTMLElement | null>;
  reader: RefObject<HTMLElement | null>;
  isSearchOpen: boolean;
};

export function useControlsBar({ controls, reader, isSearchOpen }: ControlsBarOptions) {
  const isReading = useIsReading();
  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const isInUse = isSearchOpen || isTyping;

  if (isReading && isOpen && !isInUse) {
    setIsOpen(false);
  }

  useEffect(() => {
    const element = reader.current;
    if (!element || isSearchOpen) {
      return;
    }
    function closeOnPageClick(event: MouseEvent) {
      const isOnControls = event.target instanceof Node && controls.current?.contains(event.target);
      if (!isOnControls) {
        setIsOpen(false);
      }
    }
    element.addEventListener("click", closeOnPageClick);
    return () => element.removeEventListener("click", closeOnPageClick);
  }, [controls, reader, isSearchOpen]);

  function openAndFocus() {
    flushSync(() => setIsOpen(true));
    barRef.current?.focus({ preventScroll: true });
  }

  function closeAndRefocus() {
    flushSync(() => {
      setIsTyping(false);
      setIsOpen(false);
    });
    toggleRef.current?.focus({ preventScroll: true });
  }

  return {
    barRef,
    toggleRef,
    isShown: isOpen || isSearchOpen,
    isHidden: isReading,
    open: () => setIsOpen(true),
    openAndFocus,
    closeAndRefocus,
    setIsTyping,
  };
}
