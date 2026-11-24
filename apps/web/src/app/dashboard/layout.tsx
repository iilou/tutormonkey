import type { ReactNode } from "react";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border bg-card p-5 text-card-foreground sm:p-8">{children}</div>;
}
