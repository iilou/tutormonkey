import type { ComponentProps } from "react";

import { cn } from "@/utils/cn";

export function Grid({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid pt-px pl-px", className)} {...props} />;
}

type CellProps = ComponentProps<"div"> & {
  interactive?: boolean;
  selected?: boolean;
};

export function Cell({ interactive = false, selected = false, className, ...props }: CellProps) {
  return (
    <div
      data-selected={selected || undefined}
      className={cn(
        "isolate -mt-px -ml-px flex min-w-0 flex-col gap-1 border border-line px-6 py-5",
        interactive && "transition-colors duration-150 ease-out hover:bg-hover/30",
        selected && "bg-active hover:bg-active",
        className,
      )}
      {...props}
    />
  );
}

export function CellTitle({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("truncate text-sm font-medium text-fg", className)} {...props} />;
}

export function CellMeta({ className, ...props }: ComponentProps<"p">) {
  return <p className={cn("truncate text-sm text-fg-muted tabular-nums", className)} {...props} />;
}
