"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";

const DEFAULT_WIDTH = 440;
const MIN_WIDTH = 320;
const MAX_WIDTH = 640;
const MIN_READER_WIDTH = 480;
const SMALL_SCREEN_QUERY = "(width < 64rem)";

type SidePanelOptions = {
  startsOpen: boolean;
  startsClosedOnSmallScreen: boolean;
};

export function useSidePanel({ startsOpen, startsClosedOnSmallScreen }: SidePanelOptions) {
  const [isOpen, setIsOpen] = useState(() => startsOpen && !(startsClosedOnSmallScreen && isSmallScreen()));
  const [hasOpened, setHasOpened] = useState(startsOpen);
  const [preferredWidth, setPreferredWidth] = useState(DEFAULT_WIDTH);
  const [containerWidth, setContainerWidth] = useState(0);
  const containerRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  let maxWidth = MAX_WIDTH;
  if (containerWidth) {
    maxWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, containerWidth - MIN_READER_WIDTH));
  }
  const width = Math.min(preferredWidth, maxWidth);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => setContainerWidth(Math.floor(entry.contentRect.width)));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isOpen && isSmallScreen()) {
      panelRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen]);

  function toggle() {
    setHasOpened(true);
    setIsOpen(!isOpen);
  }

  function close() {
    setIsOpen(false);
    toggleRef.current?.focus();
  }

  function closeOnEscape(event: KeyboardEvent) {
    const isEscape = event.key === "Escape";
    if (!isEscape || event.defaultPrevented || !isSmallScreen()) {
      return;
    }
    close();
  }

  function resize(nextWidth: number) {
    const clampedWidth = Math.min(maxWidth, Math.max(MIN_WIDTH, Math.round(nextWidth)));
    setPreferredWidth(clampedWidth);
  }

  return {
    isOpen,
    hasOpened,
    width,
    minWidth: MIN_WIDTH,
    maxWidth,
    containerRef,
    panelRef,
    toggleRef,
    toggle,
    close,
    closeOnEscape,
    resize,
  };
}

function isSmallScreen() {
  return window.matchMedia(SMALL_SCREEN_QUERY).matches;
}
