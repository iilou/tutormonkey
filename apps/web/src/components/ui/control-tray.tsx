import type { ComponentProps } from "react";

import { cn } from "@/utils/cn";

type ControlTrayProps = ComponentProps<"div"> & {
  isFloating?: boolean;
};

export function ControlTray({ isFloating = false, className, ...props }: ControlTrayProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-1 rounded-tray bg-surface p-1 ring-1 ring-line-faint inset-shadow-lit",
        isFloating && "shadow-floating",
        className,
      )}
      {...props}
    />
  );
}

export function ControlTrayDivider({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("mx-1 h-5 w-px shrink-0 bg-line", className)} />;
}
