"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { isSmallScreen } from "./is-small-screen";

const DEFAULT_WIDTH = 440;
const MIN_WIDTH = 380;
const MAX_WIDTH = 640;
const MIN_READER_WIDTH = 480;

type SidePanelOptions = {
  startsOpen: boolean;
  startsClosedOnSmallScreen: boolean;
  reservedWidth: number;
};

export function useSidePanel({ startsOpen, startsClosedOnSmallScreen, reservedWidth }: SidePanelOptions) {
  const [isOpen, setIsOpen] = useState(() => startsOpen && !(startsClosedOnSmallScreen && isSmallScreen()));
  const [hasOpened, setHasOpened] = useState(startsOpen);
  const [preferredWidth, setPreferredWidth] = useState(DEFAULT_WIDTH);
  const [containerWidth, setContainerWidth] = useState(0);
  const containerRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  let maxWidth = MAX_WIDTH;
  if (containerWidth) {
    const roomBesideReader = containerWidth - MIN_READER_WIDTH - reservedWidth;
    maxWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, roomBesideReader));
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
    const panel = panelRef.current;
    const hasFocusInside = panel?.contains(document.activeElement) ?? false;
    if (isOpen && isSmallScreen() && !hasFocusInside) {
      panel?.focus({ preventScroll: true });
    }
  }, [isOpen]);

  function toggle() {
    setHasOpened(true);
    setIsOpen(!isOpen);
  }

  function hide() {
    setIsOpen(false);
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
    hide,
    close,
    closeOnEscape,
    resize,
  };
}
