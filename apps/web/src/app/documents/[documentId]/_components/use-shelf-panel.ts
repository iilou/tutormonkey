"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { isSmallScreen } from "./is-small-screen";

const DEFAULT_WIDTH = 240;
const MIN_WIDTH = 200;
const MAX_WIDTH = 360;
const OPEN_STORAGE_KEY = "tutormonkey:shelf-open";

let rememberedWidth = DEFAULT_WIDTH;

export function useShelfPanel() {
  const [isOpen, setIsOpen] = useState(() => readStoredShelfOpen() && !isSmallScreen());
  const [width, setWidth] = useState(rememberedWidth);
  const panelRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen && isSmallScreen()) {
      panelRef.current?.focus({ preventScroll: true });
    }
  }, [isOpen]);

  function setOpen(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    storeShelfOpen(nextIsOpen);
  }

  function toggle() {
    setOpen(!isOpen);
  }

  function hide() {
    setOpen(false);
  }

  function close() {
    setOpen(false);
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
    const clampedWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(nextWidth)));
    setWidth(clampedWidth);
    rememberedWidth = clampedWidth;
  }

  return {
    isOpen,
    width,
    minWidth: MIN_WIDTH,
    maxWidth: MAX_WIDTH,
    panelRef,
    toggleRef,
    toggle,
    hide,
    close,
    closeOnEscape,
    resize,
  };
}

export function readStoredShelfOpen() {
  return window.sessionStorage.getItem(OPEN_STORAGE_KEY) === "true";
}

export function storeShelfOpen(isOpen: boolean) {
  window.sessionStorage.setItem(OPEN_STORAGE_KEY, String(isOpen));
}

export function rememberedShelfWidth() {
  return rememberedWidth;
}
