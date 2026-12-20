import { Check } from "lucide-react";

import { cn } from "@/utils/cn";

import type { MenuItem } from "./menu";

export function MenuRow({ item, hasIcons, onSelect }: { item: MenuItem; hasIcons: boolean; onSelect: () => void }) {
  let currentMarker: "true" | undefined;
  if (item.checked) {
    currentMarker = "true";
  }

  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      data-checked={item.checked}
      aria-current={currentMarker}
      onClick={onSelect}
      className={cn(
        "col-span-full grid h-8 grid-cols-subgrid items-center rounded-lg px-2 text-left text-sm text-fg-secondary",
        "transition-colors duration-150 ease-out hover:bg-menu-hover hover:text-fg",
        "focus-visible:bg-menu-hover focus-visible:text-fg focus-visible:outline-none [&_svg]:size-3.5",
        hasIcons && "h-9",
        item.checked && "text-fg",
        item.danger && "text-danger hover:bg-danger-surface hover:text-danger focus-visible:text-danger",
      )}
    >
      {hasIcons && (
        <span className="flex size-6 items-center justify-center rounded-tab hairline border-line bg-surface">
          {item.icon}
        </span>
      )}
      <span title={item.label} className="min-w-0 truncate">
        {item.label}
      </span>
      <RowEnd item={item} />
    </button>
  );
}

function RowEnd({ item }: { item: MenuItem }) {
  if (item.detail) {
    return <span className="text-xs text-fg-muted/70">{item.detail}</span>;
  }
  if (item.checked) {
    return <Check aria-hidden="true" className="text-fg" />;
  }
  return <span />;
}
