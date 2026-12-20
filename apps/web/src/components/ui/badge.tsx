import type { ComponentProps } from "react";

import { cn } from "@/utils/cn";

export function Badge({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn(
        "inline-flex h-5 w-fit items-center rounded-full hairline border-line px-2",
        "font-display text-2xs text-fg-secondary tabular-nums",
        className,
      )}
      {...props}
    />
  );
}
