import type { ComponentProps } from "react";

import { IconButton } from "@/components/ui/button";
import { cn } from "@/utils/cn";

export function FloatingButton({ className, ...props }: ComponentProps<typeof IconButton>) {
  return (
    <IconButton
      variant="secondary"
      size="lg"
      className={cn("bg-popover text-fg shadow-floating hover:bg-surface-elevated", className)}
      {...props}
    />
  );
}
