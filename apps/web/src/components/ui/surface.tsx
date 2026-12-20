import type { HTMLAttributes } from "react";

import { cn } from "@/utils/cn";

const variants = {
  resting: "bg-surface ring-1 ring-line-faint",
  floating: "bg-surface ring-1 ring-line-faint inset-shadow-lit",
  paper: "bg-surface edge-lit",
  inset: "bg-canvas",
};

const paddings = {
  none: "p-0",
  xs: "p-1",
  sm: "p-3",
  md: "p-4",
  lg: "p-5",
  xl: "p-8",
};

export type SurfaceStyleOptions = {
  variant?: keyof typeof variants;
  padding?: keyof typeof paddings;
  isRow?: boolean;
  className?: string;
};

export function surfaceStyles({ variant = "resting", padding = "none", isRow = false, className }: SurfaceStyleOptions) {
  let radius = "rounded-tray";
  if (padding === "xs") {
    radius = "rounded-bar";
  }
  return cn(
    radius,
    variants[variant],
    paddings[padding],
    isRow && "flex min-w-0 items-center gap-1",
    className,
  );
}

type SurfaceProps = HTMLAttributes<HTMLElement> &
  SurfaceStyleOptions & {
    as?: "div" | "section" | "li";
  };

export function Surface({ as: Tag = "div", variant, padding, isRow, className, ...props }: SurfaceProps) {
  return <Tag className={surfaceStyles({ variant, padding, isRow, className })} {...props} />;
}

export function SurfaceDivider({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("mx-1 h-5 w-px shrink-0 bg-line", className)} />;
}
