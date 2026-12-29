import type { ReactNode } from "react";

export function BelowHeader({ children }: { children: ReactNode }) {
  return <div className="pt-(--header-height,0px)">{children}</div>;
}
