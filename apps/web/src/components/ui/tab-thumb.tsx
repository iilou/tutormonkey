import type { ReactNode } from "react";

import type { TabItem, TabsVariant } from "@/components/ui/tabs";
import type { ThumbBox } from "@/components/ui/use-sliding-thumb";
import { cn } from "@/utils/cn";

export function TabSlot<Id extends string>({ tab, variant, children }: { tab: TabItem<Id>; variant?: TabsVariant; children: ReactNode }) {
  const hasDivider = tab.isSplit && variant !== "underline";
  if (!hasDivider) {
    return children;
  }
  return (
    <>
      <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 self-center bg-line" />
      {children}
    </>
  );
}

export function TabThumb({ variant = "underline", box }: { variant?: TabsVariant; box: ThumbBox | null }) {
  const hasThumb = variant === "segmented" || variant === "nav";
  if (!hasThumb || !box) {
    return null;
  }
  return (
    <span
      aria-hidden="true"
      data-testid="tab-thumb"
      style={{ width: box.width, transform: `translateX(${box.left}px)` }}
      className={cn(
        "pointer-events-none absolute inset-y-[3px] left-0 bg-active inset-shadow-lit",
        "transition-[transform,width] duration-[220ms] ease-out-soft",
        variant === "segmented" && "rounded-tab",
        variant === "nav" && "rounded-full",
      )}
    />
  );
}
