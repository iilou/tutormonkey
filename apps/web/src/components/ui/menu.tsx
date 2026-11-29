"use client";

import { Check } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { buttonStyles } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export type MenuItem = {
  label: string;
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
  className?: string;
};

export function Menu({ trigger, triggerLabel, items, align = "start", disabled = false, className }: MenuProps) {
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
    focusItem(menu, 0);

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

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const menu = event.currentTarget;
    const itemCount = menu.querySelectorAll("[role=menuitem]").length;
    const currentIndex = Array.from(menu.querySelectorAll("[role=menuitem]")).indexOf(
      document.activeElement as Element,
    );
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
      return;
    }
    event.preventDefault();
    focusItem(menu, nextIndex);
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
        className={buttonStyles({ variant: "ghost", size: "sm", className })}
      >
        {trigger}
      </button>
      <div
        ref={menuRef}
        id={menuId}
        popover="manual"
        role="menu"
        onKeyDown={moveFocus}
        className="m-0 min-w-44 rounded-floating border border-line-strong bg-surface-elevated p-1 text-fg-secondary shadow-floating"
      >
        {isOpen &&
          items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => selectItem(item)}
              className={cn(
                "flex h-8 w-full items-center gap-2 rounded-control px-2 text-left text-sm",
                "transition-colors duration-150 ease-out hover:bg-hover hover:text-fg",
                "focus-visible:bg-hover focus-visible:text-fg focus-visible:outline-none [&_svg]:size-4",
                item.danger && "text-danger hover:text-danger focus-visible:text-danger",
              )}
            >
              {item.icon}
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.checked && <Check aria-label="Selected" className="text-fg" />}
            </button>
          ))}
      </div>
    </>
  );
}

function placeMenu(menu: HTMLElement, trigger: HTMLElement, align: "start" | "end") {
  const rect = trigger.getBoundingClientRect();
  const menuHeight = menu.getBoundingClientRect().height;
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
  menu.style.left = `${rect.left}px`;
  menu.style.right = "auto";
}

function focusItem(menu: HTMLElement, index: number) {
  const items = menu.querySelectorAll<HTMLElement>("[role=menuitem]");
  items[index]?.focus();
}
