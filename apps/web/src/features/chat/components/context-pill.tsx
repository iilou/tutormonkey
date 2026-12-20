"use client";

import { Plus, X } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";

import { chipStyles } from "@/components/ui/chip";
import { MarkdownContent } from "@/components/ui/markdown-content";
import { surfaceStyles } from "@/components/ui/surface";
import { usePopover } from "@/components/ui/use-popover";

const labelStyles = "inline-flex h-full items-center gap-1.5 rounded-full pl-2 [&_svg]:size-3 [&_svg]:shrink-0 [&_svg]:text-fg-muted";

type ContextPillProps = {
  label: string;
  icon: ReactNode;
  text: string;
  isIncluded: boolean;
  actionLabel: string;
  onAction: () => void;
};

export function ContextPill({ label, icon, text, isIncluded, actionLabel, onAction }: ContextPillProps) {
  const { isOpen, panelId, triggerRef, panelRef, toggleFromTrigger, closeAndRefocus } = usePopover({ align: "start" });

  function closeOnEscape(event: KeyboardEvent) {
    const isEscape = event.key === "Escape";
    if (!isOpen || !isEscape) {
      return;
    }
    event.preventDefault();
    closeAndRefocus();
  }

  let tone: "context" | "dashed" = "context";
  let stateStyles = "has-[[data-pill-action]:hover]:bg-active has-[[data-pill-action]:hover]:text-fg-secondary";
  let ActionIcon = X;
  if (!isIncluded) {
    tone = "dashed";
    stateStyles = "hover:bg-active hover:text-fg has-[[data-pill-action]:hover]:text-fg-muted";
    ActionIcon = Plus;
  }

  return (
    <div className={chipStyles({ tone, size: "sm", className: `pr-0.5 ${stateStyles}` })}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={toggleFromTrigger}
        onKeyDown={closeOnEscape}
        className={labelStyles}
      >
        {icon}
        <span className="whitespace-nowrap">{label}</span>
      </button>
      <button
        type="button"
        data-pill-action
        aria-label={actionLabel}
        onClick={onAction}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-fg-muted transition-colors duration-150 ease-out hover:bg-raised hover:text-fg"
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
        className={surfaceStyles({ variant: "floating", padding: "xs", className: "m-0 w-80 max-w-[calc(100vw-2rem)]" })}
      >
        {isOpen && (
          <div tabIndex={0} className="max-h-48 overflow-auto px-2 py-1.5 text-xs focus-visible:outline-none">
            <PreviewText text={text} />
          </div>
        )}
      </div>
    </div>
  );
}

function PreviewText({ text }: { text: string }) {
  const hasText = text.trim() !== "";
  if (!hasText) {
    return <p className="text-fg-muted">No text to preview yet.</p>;
  }
  return <MarkdownContent content={text} />;
}
