"use client";

import { Fragment, type ReactNode, type RefObject, useEffect } from "react";

import { type ButtonSize, type ButtonVariant, buttonStyles } from "@/components/ui/button";
import { MenuDivider } from "@/components/ui/menu-divider";
import { MenuRow } from "@/components/ui/menu-row";
import { type MenuAlign, useMenu } from "@/components/ui/use-menu";
import { cn } from "@/utils/cn";

export type MenuItem = {
  label: string;
  detail?: string;
  onSelect: () => void;
  icon?: ReactNode;
  checked?: boolean;
  danger?: boolean;
  startsGroup?: boolean;
};

type MenuProps = {
  trigger: ReactNode;
  triggerLabel?: string;
  items: MenuItem[];
  align?: MenuAlign;
  disabled?: boolean;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  contextAreaRef?: RefObject<HTMLElement | null>;
  isContextMenuDisabled?: boolean;
};

export function Menu({
  trigger,
  triggerLabel,
  items,
  align = "start",
  disabled = false,
  variant = "ghost",
  size = "sm",
  className,
  contextAreaRef,
  isContextMenuDisabled = false,
}: MenuProps) {
  const hasIcons = items.some((item) => item.icon !== undefined);
  let columns = "grid-cols-[minmax(0,1fr)_auto]";
  if (hasIcons) {
    columns = "grid-cols-[auto_minmax(0,1fr)_auto]";
  }
  const menu = useMenu(align);
  const { openAt } = menu;

  useEffect(() => {
    const area = contextAreaRef?.current;
    if (!area || isContextMenuDisabled) {
      return;
    }

    function openAtPointer(event: MouseEvent) {
      event.preventDefault();
      openAt({ x: event.clientX, y: event.clientY });
    }

    area.addEventListener("contextmenu", openAtPointer);
    return () => area.removeEventListener("contextmenu", openAtPointer);
  }, [contextAreaRef, isContextMenuDisabled, openAt]);

  function selectItem(item: MenuItem) {
    menu.closeAndRefocus();
    item.onSelect();
  }

  return (
    <>
      <button
        {...menu.triggerProps}
        aria-label={triggerLabel}
        disabled={disabled}
        className={buttonStyles({ variant, size, className })}
      >
        {trigger}
      </button>
      <div {...menu.menuProps}>
        {menu.isOpen && (
          <div className={cn("grid gap-x-2", columns)}>
            {items.map((item, index) => (
              <Fragment key={`${index}-${item.label}`}>
                {item.startsGroup && <MenuDivider />}
                <MenuRow item={item} hasIcons={hasIcons} onSelect={() => selectItem(item)} />
              </Fragment>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
