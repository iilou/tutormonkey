"use client";

import { ChevronDown, Plus, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { placeMenu } from "@/components/ui/menu";
import { cn } from "@/utils/cn";

type ContextPillProps = {
  label: string;
  icon: ReactNode;
  text: string;
  isIncluded: boolean;
  actionLabel: string;
  onAction: () => void;
};

export function ContextPill({ label, icon, text, isIncluded, actionLabel, onAction }: ContextPillProps) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!isOpen || !panel || !trigger) {
      return;
    }
    panel.showPopover();
    placeMenu(panel, trigger, "start");

    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target as Node;
      const isInside = panel?.contains(target) || trigger?.contains(target);
      if (!isInside) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      panel.hidePopover();
    };
  }, [isOpen]);

  function closeOnEscape(event: KeyboardEvent) {
    const isEscape = event.key === "Escape";
    if (!isOpen || !isEscape) {
      return;
    }
    event.preventDefault();
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  let ActionIcon = X;
  if (!isIncluded) {
    ActionIcon = Plus;
  }

  return (
    <div
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-chip pr-1 text-xs transition-colors duration-150 ease-out",
        isIncluded && "bg-surface-subtle text-fg-secondary",
        !isIncluded && "text-fg-muted ring-1 ring-line ring-inset",
      )}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
        onKeyDown={closeOnEscape}
        className="inline-flex h-full items-center gap-1.5 rounded-chip pl-2 hover:text-fg [&_svg]:size-3 [&_svg]:shrink-0 [&_svg]:text-fg-muted"
      >
        {icon}
        <span className="whitespace-nowrap">{label}</span>
        <ChevronDown />
      </button>
      <button
        type="button"
        aria-label={actionLabel}
        onClick={onAction}
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-chip text-fg-muted hover:text-fg"
      >
        <ActionIcon className="size-3" />
      </button>
      <div
        ref={panelRef}
        id={panelId}
        popover="manual"
        role="region"
        aria-label={label}
        onKeyDown={closeOnEscape}
        className="m-0 w-80 max-w-[calc(100vw-2rem)] rounded-floating border border-line-strong bg-surface-elevated p-1 shadow-floating"
      >
        {isOpen && (
          <p
            tabIndex={0}
            className="max-h-48 overflow-auto px-2 py-1.5 text-xs wrap-anywhere whitespace-pre-wrap text-fg-muted focus-visible:outline-none"
          >
            {text}
          </p>
        )}
      </div>
    </div>
  );
}
