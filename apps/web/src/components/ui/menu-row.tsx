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
        "col-span-full grid h-8 grid-cols-subgrid items-center rounded-floating px-2 text-left text-sm",
        "focus-visible:bg-hover focus-visible:text-fg focus-visible:outline-none [&_svg]:size-4",
        item.checked && "bg-hover text-fg transition-none",
        !item.checked && "transition-colors duration-150 ease-out hover:bg-hover hover:text-fg",
        item.danger && "text-danger hover:text-danger focus-visible:text-danger",
      )}
    >
      {hasIcons && <span className="flex">{item.icon}</span>}
      <span title={item.label} className="min-w-0 truncate">
        {item.label}
      </span>
      <span className="text-xs text-fg-muted/70">{item.detail}</span>
    </button>
  );
}
