import type { ComponentProps } from "react";

import { IconButton } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export function DockButton({ className, ...props }: ComponentProps<typeof IconButton>) {
  return (
    <IconButton
      className={cn(
        "relative size-8 rounded-full text-fg-secondary @lg:size-9",
        "transition-[background-color,color,scale,opacity] duration-200 ease-out-soft active:scale-[0.92]",
        "focus-visible:-outline-offset-2 disabled:opacity-30",
        "aria-expanded:text-fg aria-pressed:text-fg",
        className,
      )}
      {...props}
    />
  );
}
