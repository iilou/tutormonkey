"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { type ButtonVariant, buttonStyles } from "@/components/ui/button";
import { MenuRow } from "@/components/ui/menu-row";
import { cn } from "@/utils/cn";

export type MenuItem = {
  label: string;
  detail?: string;
  onSelect: () => void;
  icon?: ReactNode;
  checked?: boolean;
  danger?: boolean;
};

type MenuProps = {
  trigger: ReactNode;
  triggerLabel?: string;
  items: MenuItem[];
  align?: "start" | "end";
  disabled?: boolean;
  variant?: ButtonVariant;
  className?: string;
};

export function Menu({
  trigger,
  triggerLabel,
  items,
  align = "start",
  disabled = false,
  variant = "ghost",
  className,
}: MenuProps) {
  const hasIcons = items.some((item) => item.icon !== undefined);
  let columns = "grid-cols-[minmax(0,1fr)_auto]";
  if (hasIcons) {
    columns = "grid-cols-[auto_minmax(0,1fr)_auto]";
  }
  const [isOpen, setIsOpen] = useState(false);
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
    placeMenu(menu, triggerButton, align);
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
      menu.hidePopover();
    };
  }, [isOpen, align]);

  function closeAndRefocus() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function selectItem(item: MenuItem) {
    closeAndRefocus();
    item.onSelect();
  }

  function openWithArrows(event: KeyboardEvent<HTMLButtonElement>) {
    const isArrowKey = event.key === "ArrowDown" || event.key === "ArrowUp";
    if (!isArrowKey) {
      return;
    }
    event.preventDefault();
    setIsOpen(true);
  }

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const menuItems = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]"));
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

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        aria-label={triggerLabel}
        disabled={disabled}
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
        onKeyDown={openWithArrows}
        className={buttonStyles({ variant, size: "sm", className })}
      >
        {trigger}
      </button>
      <div
        ref={menuRef}
        id={menuId}
        popover="manual"
        role="menu"
        onKeyDown={moveFocus}
        className="m-0 max-w-80 min-w-44 rounded-floating border border-line-strong bg-surface-elevated p-1 text-fg-secondary shadow-floating"
      >
        {isOpen && (
          <div className={cn("grid gap-x-2", columns)}>
            {items.map((item, index) => (
              <MenuRow key={`${index}-${item.label}`} item={item} hasIcons={hasIcons} onSelect={() => selectItem(item)} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export function placeMenu(menu: HTMLElement, trigger: HTMLElement, align: "start" | "end") {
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
  if (align === "end") {
    menu.style.right = `${window.innerWidth - rect.right}px`;
    menu.style.left = "auto";
    return;
  }
  const rightmostLeft = window.innerWidth - menuWidth - 8;
  const left = Math.max(8, Math.min(rect.left, rightmostLeft));
  menu.style.left = `${left}px`;
  menu.style.right = "auto";
}

function focusStartingItem(menu: HTMLElement) {
  const checkedItem = menu.querySelector<HTMLElement>("[data-checked=true]");
  const firstItem = menu.querySelector<HTMLElement>("[role=menuitem]");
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
