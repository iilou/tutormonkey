"use client";

import { Check, SlidersHorizontal } from "lucide-react";
import { type FocusEvent, type KeyboardEvent, useId } from "react";

import { buttonStyles } from "@/components/ui/button";
import { surfaceStyles } from "@/components/ui/surface";
import { usePopover } from "@/components/ui/use-popover";
import { cn } from "@/utils/cn";

export type FilterGroup = {
  id: string;
  label: string;
  options: { id: string; label: string }[];
  selected: string | null;
  onSelect: (optionId: string) => void;
};

type FilterPanelProps = {
  label: string;
  groups: FilterGroup[];
  isFiltering: boolean;
};

export function FilterPanel({ label, groups, isFiltering }: FilterPanelProps) {
  const { isOpen, panelId, triggerRef, panelRef, toggleFromTrigger, close, closeAndRefocus } = usePopover({
    align: "end",
    onShown: focusPanel,
  });
  const visibleGroups = groups.filter((group) => group.options.length > 0);
  let triggerLabel = label;
  if (isFiltering) {
    triggerLabel = `${label}, filters on`;
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeAndRefocus();
    }
  }

  function closeWhenLeft(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    const hasLeft = next !== null && next !== triggerRef.current && !event.currentTarget.contains(next);
    if (hasLeft) {
      close();
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={triggerLabel}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={toggleFromTrigger}
        className={buttonStyles({
          variant: "ghost",
          className: "relative size-9 rounded-full px-0 aria-expanded:bg-hover aria-expanded:text-fg",
        })}
      >
        <SlidersHorizontal />
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1.5 right-1.5 size-1.5 scale-0 rounded-full bg-fg ring-2 ring-canvas transition-[scale] duration-200 ease-out-soft",
            isFiltering && "scale-100",
          )}
        />
      </button>
      <div
        ref={panelRef}
        id={panelId}
        popover="manual"
        role="dialog"
        aria-label={label}
        aria-hidden={!isOpen}
        tabIndex={-1}
        onKeyDown={closeOnEscape}
        onBlur={closeWhenLeft}
        className={surfaceStyles({
          variant: "floating",
          padding: "sm",
          className:
            "m-0 max-h-[min(70dvh,32rem)] w-64 softens-as-popover overflow-y-auto text-fg-secondary outline-none quiet-scrollbar",
        })}
      >
        <div className="flex flex-col gap-3">
          {visibleGroups.map((group) => (
            <PanelGroup key={group.id} group={group} />
          ))}
        </div>
      </div>
    </>
  );
}

function PanelGroup({ group }: { group: FilterGroup }) {
  const labelId = useId();

  return (
    <div role="group" aria-labelledby={labelId}>
      <p id={labelId} className="px-2 pb-1 text-xs text-fg-muted">
        {group.label}
      </p>
      {group.options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={group.selected === option.id}
          onClick={() => group.onSelect(option.id)}
          className={cn(
            "group flex h-8 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2 text-left text-sm text-fg-secondary",
            "transition-colors duration-150 ease-out hover:bg-menu-hover hover:text-fg aria-pressed:text-fg",
            "focus-visible:-outline-offset-2",
          )}
        >
          <span title={option.label} className="min-w-0 truncate">
            {option.label}
          </span>
          <Check
            aria-hidden="true"
            className="size-3.5 shrink-0 scale-50 opacity-0 transition-[opacity,scale] duration-200 ease-out-soft group-aria-pressed:scale-100 group-aria-pressed:opacity-100"
          />
        </button>
      ))}
    </div>
  );
}

function focusPanel(panel: HTMLElement) {
  panel.focus({ preventScroll: true });
}
