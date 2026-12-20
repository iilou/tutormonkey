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
  const menuHeight = menu.getBoundingClientRect().height;
  const menuWidth = menu.getBoundingClientRect().width;
  const spaceBelow = window.innerHeight - point.y;
  const opensAbove = spaceBelow < menuHeight + 8 && point.y > spaceBelow;
  if (opensAbove) {
    menu.style.top = "auto";
    menu.style.bottom = `${window.innerHeight - point.y + 4}px`;
  } else {
    menu.style.top = `${point.y + 4}px`;
    menu.style.bottom = "auto";
  }
  const rightmostLeft = window.innerWidth - menuWidth - 8;
  const left = Math.max(8, Math.min(point.x, rightmostLeft));
  menu.style.left = `${left}px`;
  menu.style.right = "auto";
}

export function followTrigger(menu: HTMLElement, trigger: HTMLElement, align: PopoverAlign) {
  function place() {
    placeMenu(menu, trigger, align);
  }

  place();
  window.addEventListener("resize", place);
  window.addEventListener("scroll", place, { capture: true, passive: true });
  return () => {
    window.removeEventListener("resize", place);
    window.removeEventListener("scroll", place, { capture: true });
  };
}

export function placeMenu(menu: HTMLElement, trigger: HTMLElement, align: PopoverAlign) {
  const rect = trigger.getBoundingClientRect();
  const menuHeight = menu.getBoundingClientRect().height;
  const menuWidth = menu.getBoundingClientRect().width;
  const spaceBelow = window.innerHeight - rect.bottom;
  const opensAbove = spaceBelow < menuHeight + 8 && rect.top > spaceBelow;
  if (opensAbove) {
    menu.style.top = "auto";
    menu.style.bottom = `${window.innerHeight - rect.top + 4}px`;
  } else {
    menu.style.top = `${rect.bottom + 4}px`;
    menu.style.bottom = "auto";
  }
  let wantedLeft = rect.left;
  if (align === "end") {
    wantedLeft = rect.right - menuWidth;
  }
  const rightmostLeft = window.innerWidth - menuWidth - 8;
  const left = Math.max(8, Math.min(wantedLeft, rightmostLeft));
  menu.style.left = `${left}px`;
  menu.style.right = "auto";
}
