import type { ReactNode } from "react";

import { PageKeycap } from "./page-keycap";

export function DemoQuestion({ children }: { children: ReactNode }) {
  return <p className="max-w-[85%] self-end rounded-control bg-surface-subtle px-3 py-2">{children}</p>;
}

export function DemoAnswer({ page, children }: { page: number; children: ReactNode }) {
  return (
    <p className="leading-relaxed text-fg">
      {children} <PageKeycap page={page} />
    </p>
  );
}
