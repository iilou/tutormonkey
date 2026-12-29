"use client";

import { Fragment, type ReactNode, useId } from "react";

import { cn } from "@/utils/cn";

export type FilterChip = {
  id: string;
  label: string;
  icon?: ReactNode;
};

export type FilterGroup = {
  id: string;
  label: string;
  chips: FilterChip[];
  selected: string | null;
  onSelect: (chipId: string | null) => void;
};

type FilterChipsProps = {
  label: string;
  groups: FilterGroup[];
  className?: string;
};

export function FilterChips({ label, groups, className }: FilterChipsProps) {
  const visibleGroups = groups.filter((group) => group.chips.length > 0);

  return (
    <div className={cn("border-t border-line", className)}>
      <div
        role="group"
        aria-label={label}
        className={cn(
          "flex scroll-pr-8 items-center gap-3 overflow-x-auto pt-4 pr-8 pb-1 [scrollbar-width:none]",
          "[mask-image:linear-gradient(to_left,transparent,black_2rem)]",
        )}
      >
        {visibleGroups.map((group, index) => (
          <Fragment key={group.id}>
            {index > 0 && <span aria-hidden="true" className="h-4 w-px shrink-0 bg-line" />}
            <ChipGroup group={group} />
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function ChipGroup({ group }: { group: FilterGroup }) {
  const labelId = useId();

  function toggle(chipId: string) {
    if (group.selected === chipId) {
      group.onSelect(null);
      return;
    }
    group.onSelect(chipId);
  }

  return (
    <div role="group" aria-labelledby={labelId} className="flex shrink-0 items-center gap-1.5">
      <span id={labelId} className="mr-1 text-sm text-fg-muted">
        {group.label}
      </span>
      {group.chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          aria-pressed={group.selected === chip.id}
          onClick={() => toggle(chip.id)}
          className={cn(
            "inline-flex h-[31px] shrink-0 items-center gap-1.5 rounded-control px-2.5 text-sm text-fg-secondary",
            "transition-colors duration-150 ease-out hover:bg-hover hover:text-fg",
            "aria-pressed:bg-raised aria-pressed:text-fg aria-pressed:inset-shadow-lit",
            "[&_svg]:size-3.5 [&_svg]:shrink-0",
          )}
        >
          {chip.icon}
          <span className="max-w-40 truncate">{chip.label}</span>
        </button>
      ))}
    </div>
  );
}
