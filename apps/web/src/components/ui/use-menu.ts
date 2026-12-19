"use client";

import { type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";

export type MenuAlign = "start" | "end";

export type MenuPoint = { x: number; y: number };

const MENU_ITEM_SELECTOR = "[role=menuitem],[role=menuitemradio]";

export function useMenu(align: MenuAlign) {
  const [isOpen, setIsOpen] = useState(false);
  const [point, setPoint] = useState<MenuPoint | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    const menu = menuRef.current;
    const triggerButton = triggerRef.current;
    if (!isOpen || !menu || !triggerButton) {
      return;
    }
    menu.showPopover();
    let stopFollowing = () => {};
    if (point) {
      placeMenuAtPoint(menu, point);
    } else {
      stopFollowing = followTrigger(menu, triggerButton, align);
    }
    focusStartingItem(menu);

    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target as Node;
      const isInside = menu?.contains(target) || triggerButton?.contains(target);
      if (!isInside) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      stopFollowing();
      menu.hidePopover();
    };
  }, [isOpen, align, point]);

  const openAt = useCallback((nextPoint: MenuPoint) => {
    setPoint(nextPoint);
    setIsOpen(true);
  }, []);

  function toggleFromTrigger() {
    setPoint(null);
    setIsOpen((wasOpen) => !wasOpen);
  }

  function closeAndRefocus() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function openWithArrows(event: KeyboardEvent<HTMLButtonElement>) {
    const isArrowKey = event.key === "ArrowDown" || event.key === "ArrowUp";
    if (!isArrowKey) {
      return;
    }
    event.preventDefault();
    setPoint(null);
    setIsOpen(true);
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const menuItems = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR));
    const itemCount = menuItems.length;
    const currentIndex = menuItems.indexOf(document.activeElement as HTMLElement);
    let nextIndex: number;
    if (event.key === "ArrowDown") {
      nextIndex = (currentIndex + 1) % itemCount;
    } else if (event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + itemCount) % itemCount;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = itemCount - 1;
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeAndRefocus();
      return;
    } else if (event.key === "Tab") {
      setIsOpen(false);
      return;
    } else {
      const isTypedCharacter = event.key.length === 1;
      const isShortcut = event.ctrlKey || event.metaKey || event.altKey;
      if (isTypedCharacter && !isShortcut) {
        focusNextMatch(menuItems, currentIndex, event.key);
      }
      return;
    }
    event.preventDefault();
    menuItems[nextIndex]?.focus();
  }

  const triggerProps = {
    ref: triggerRef,
    type: "button" as const,
    "aria-haspopup": "menu" as const,
    "aria-expanded": isOpen,
    "aria-controls": menuId,
    onClick: toggleFromTrigger,
    onKeyDown: openWithArrows,
  };
  const menuProps = {
    ref: menuRef,
    id: menuId,
    popover: "manual" as const,
    role: "menu",
    onKeyDown: moveFocus,
    className:
      "m-0 max-w-80 min-w-44 rounded-tray bg-surface p-1.5 text-fg-secondary ring-1 ring-line-faint inset-shadow-lit shadow-floating open:animate-rise-in",
  };

  return { isOpen, openAt, closeAndRefocus, triggerProps, menuProps };
}

export function placeMenuAtPoint(menu: HTMLElement, point: MenuPoint) {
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

export function followTrigger(menu: HTMLElement, trigger: HTMLElement, align: MenuAlign) {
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

export function placeMenu(menu: HTMLElement, trigger: HTMLElement, align: MenuAlign) {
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

function focusStartingItem(menu: HTMLElement) {
  const checkedItem = menu.querySelector<HTMLElement>("[data-checked=true]");
  const firstItem = menu.querySelector<HTMLElement>(MENU_ITEM_SELECTOR);
  const startingItem = checkedItem ?? firstItem;
  startingItem?.focus();
}

function focusNextMatch(menuItems: HTMLElement[], currentIndex: number, typedCharacter: string) {
  const itemsAfterCurrent = menuItems.slice(currentIndex + 1);
  const itemsUpToCurrent = menuItems.slice(0, currentIndex + 1);
  const searchOrder = [...itemsAfterCurrent, ...itemsUpToCurrent];
  const prefix = typedCharacter.toLocaleLowerCase();
  const match = searchOrder.find((item) => item.textContent?.toLocaleLowerCase().startsWith(prefix));
  match?.focus();
}
