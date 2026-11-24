import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

const variants = {
  default: "bg-card text-card-foreground",
  success: "bg-accent text-accent-foreground",
  destructive: "bg-destructive-surface text-destructive",
};

type AlertProps = ComponentProps<"div"> & {
  variant?: keyof typeof variants;
};

export function Alert({ className, variant = "default", ...props }: AlertProps) {
  return (
    <div
      data-slot="alert"
      role="status"
      className={cn("rounded-lg border px-4 py-3 text-sm", variants[variant], className)}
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
