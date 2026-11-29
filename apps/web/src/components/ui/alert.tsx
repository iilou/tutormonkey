import type { ComponentProps } from "react";

import { cn } from "@/utils/cn";

const variants = {
  default: "border-line bg-surface text-fg-secondary",
  success: "border-line bg-surface text-fg",
  destructive: "border-danger/30 bg-danger-surface text-danger",
};

type AlertProps = ComponentProps<"div"> & {
  variant?: keyof typeof variants;
};

export function Alert({ className, variant = "default", ...props }: AlertProps) {
  return (
    <div
      data-slot="alert"
      role="status"
      className={cn("rounded-control border px-4 py-3 text-sm", variants[variant], className)}
      {...props}
    />
  );
}

export function AlertDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="alert-description"
      className={cn("leading-relaxed", className)}
      {...props}
    />
  );
}
