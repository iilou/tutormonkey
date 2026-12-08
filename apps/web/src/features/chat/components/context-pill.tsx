"use client";

import { Plus, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { placeMenu } from "@/components/ui/menu";
import { cn } from "@/utils/cn";

const labelStyles = "inline-flex h-full items-center gap-1.5 rounded-full pl-2 [&_svg]:size-3 [&_svg]:shrink-0 [&_svg]:text-fg-muted";

type ContextPillProps = {
  label: string;
  icon: ReactNode;
  text: string | null;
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

  const hasPreview = text !== null;
  let ActionIcon = X;
  if (!isIncluded) {
    ActionIcon = Plus;
  }

  return (
    <div
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full border pr-0.5 text-xs transition-colors duration-150 ease-out",
        isIncluded && "border-transparent bg-active text-fg-secondary hover:bg-raised hover:text-fg",
        isIncluded && "has-[[data-pill-action]:hover]:bg-active has-[[data-pill-action]:hover]:text-fg-secondary",
        !isIncluded && "border-dashed border-line-strong text-fg-muted hover:bg-active hover:text-fg",
        !isIncluded && "has-[[data-pill-action]:hover]:text-fg-muted",
      )}
    >
      {hasPreview && (
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => setIsOpen((wasOpen) => !wasOpen)}
          onKeyDown={closeOnEscape}
          className={labelStyles}
        >
          {icon}
          <span className="whitespace-nowrap">{label}</span>
        </button>
      )}
      {!hasPreview && (
        <span className={labelStyles}>
          {icon}
          <span className="whitespace-nowrap">{label}</span>
        </span>
      )}
      <button
        type="button"
        data-pill-action
        aria-label={actionLabel}
        onClick={onAction}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors duration-150 ease-out hover:bg-raised hover:text-fg"
      >
        <ActionIcon className="size-3" />
      </button>
      {hasPreview && (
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
      )}
    </div>
  );
}
