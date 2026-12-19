import type { ReactNode } from "react";

import { SiteHeader } from "./site-header";

export function SiteLayout({ children, headerActions }: { children: ReactNode; headerActions?: ReactNode }) {
  return (
    <div className="min-h-dvh surface-dots">
      <SiteHeader actions={headerActions} />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
        {children}
      </main>
    </div>
  );
}
