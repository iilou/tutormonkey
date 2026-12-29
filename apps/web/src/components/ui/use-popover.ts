"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

export type PopoverAlign = "start" | "end";

export type PopoverPoint = { x: number; y: number };

type UsePopoverOptions = {
  align: PopoverAlign;
  onShown?: (panel: HTMLElement) => void;
};

export function usePopover({ align, onShown }: UsePopoverOptions) {
  const [isOpen, setIsOpen] = useState(false);
  const [point, setPoint] = useState<PopoverPoint | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    const panel = panelRef.current;
    const triggerButton = triggerRef.current;
    if (!isOpen || !panel || !triggerButton) {
      return;
    }
    panel.showPopover();
    let stopFollowing = () => {};
    if (point) {
      placeMenuAtPoint(panel, point);
    } else {
      stopFollowing = followTrigger(panel, triggerButton, align);
    }
    onShown?.(panel);

    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target as Node;
      const isInside = panel?.contains(target) || triggerButton?.contains(target);
      if (!isInside) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      stopFollowing();
      panel.hidePopover();
    };
  }, [isOpen, align, point, onShown]);

  const openAt = useCallback((nextPoint: PopoverPoint) => {
    setPoint(nextPoint);
    setIsOpen(true);
  }, []);

  const openFromTrigger = useCallback(() => {
    setPoint(null);
    setIsOpen(true);
  }, []);

  function toggleFromTrigger() {
    setPoint(null);
    setIsOpen((wasOpen) => !wasOpen);
  }

  function close() {
    setIsOpen(false);
  }

  function closeAndRefocus() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  return {
    isOpen,
    panelId,
    triggerRef,
    panelRef,
    openAt,
    openFromTrigger,
    toggleFromTrigger,
    close,
    closeAndRefocus,
  };
}

export function placeMenuAtPoint(menu: HTMLElement, point: PopoverPoint) {
  placeVertically(menu, point.y, point.y);
  placeHorizontally(menu, point.x);
}

export function followTrigger(menu: HTMLElement, trigger: HTMLElement, align: PopoverAlign) {
  function place() {
    placeMenu(menu, trigger, align);
  }

  place();
  window.addEventListener("resize", place);
  window.visualViewport?.addEventListener("resize", place);
  window.addEventListener("scroll", place, { capture: true, passive: true });
  return () => {
    window.removeEventListener("resize", place);
    window.visualViewport?.removeEventListener("resize", place);
    window.removeEventListener("scroll", place, { capture: true });
  };
}

export function placeMenu(menu: HTMLElement, trigger: HTMLElement, align: PopoverAlign) {
  const rect = trigger.getBoundingClientRect();
  placeVertically(menu, rect.top, rect.bottom);
  let wantedLeft = rect.left;
  if (align === "end") {
    wantedLeft = rect.right - menu.getBoundingClientRect().width;
  }
  placeHorizontally(menu, wantedLeft);
}

function placeVertically(menu: HTMLElement, anchorTop: number, anchorBottom: number) {
  const menuHeight = menu.getBoundingClientRect().height;
  const visibleTop = window.visualViewport?.offsetTop ?? 0;
  const visibleHeight = window.visualViewport?.height ?? window.innerHeight;
  const spaceAbove = anchorTop - visibleTop;
  const spaceBelow = visibleTop + visibleHeight - anchorBottom;
  const opensAbove = spaceBelow < menuHeight + 8 && spaceAbove > spaceBelow;
  if (opensAbove) {
    menu.style.top = "auto";
    menu.style.bottom = `${window.innerHeight - anchorTop + 4}px`;
  } else {
    menu.style.top = `${anchorBottom + 4}px`;
    menu.style.bottom = "auto";
  }
}

function placeHorizontally(menu: HTMLElement, wantedLeft: number) {
  const rightmostLeft = window.innerWidth - menu.getBoundingClientRect().width - 8;
  const left = Math.max(8, Math.min(wantedLeft, rightmostLeft));
  menu.style.left = `${left}px`;
  menu.style.right = "auto";
}
