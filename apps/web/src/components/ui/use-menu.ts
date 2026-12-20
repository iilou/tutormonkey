"use client";

import type { KeyboardEvent } from "react";

import { surfaceStyles } from "@/components/ui/surface";
import { type PopoverAlign, type PopoverPoint, usePopover } from "@/components/ui/use-popover";

export type MenuAlign = PopoverAlign;

export type MenuPoint = PopoverPoint;

const MENU_ITEM_SELECTOR = "[role=menuitem],[role=menuitemradio]";

export function useMenu(align: MenuAlign) {
  const popover = usePopover({ align, onShown: focusStartingItem });
  const { isOpen, panelId, triggerRef, panelRef, openAt, openFromTrigger, toggleFromTrigger, close, closeAndRefocus } = popover;

  function openWithArrows(event: KeyboardEvent<HTMLButtonElement>) {
    const isArrowKey = event.key === "ArrowDown" || event.key === "ArrowUp";
    if (!isArrowKey) {
      return;
    }
    event.preventDefault();
    openFromTrigger();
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
      close();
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
    "aria-controls": panelId,
    onClick: toggleFromTrigger,
    onKeyDown: openWithArrows,
  };
  const menuProps = {
    ref: panelRef,
    id: panelId,
    popover: "manual" as const,
    role: "menu",
    onKeyDown: moveFocus,
    className: surfaceStyles({
      variant: "floating",
      padding: "xs",
      className: "m-0 max-w-80 min-w-44 text-fg-secondary open:animate-rise-in",
    }),
  };

  return { isOpen, openAt, closeAndRefocus, triggerProps, menuProps };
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
