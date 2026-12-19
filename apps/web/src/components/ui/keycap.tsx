import type { ReactNode } from "react";

import { cn } from "@/utils/cn";

type KeycapStyleOptions = {
  isInteractive?: boolean;
  isDisabled?: boolean;
  className?: string;
};

export function keycapStyles({ isInteractive = false, isDisabled = false, className }: KeycapStyleOptions = {}) {
  return cn(
    "relative -top-px mx-0.5 inline-flex h-[18px] items-center rounded-chip border border-b-2 border-line-strong px-1.5",
    "align-middle font-mono text-2xs whitespace-nowrap lowercase tabular-nums text-fg-secondary",
    isInteractive && "cursor-pointer transition-colors duration-150 ease-out hover:bg-hover hover:text-fg",
    isDisabled && "text-fg-disabled",
    className,
  );
}

export function Keycap({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={keycapStyles({ className })}>{children}</span>;
}
