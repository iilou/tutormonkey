import type { ReactNode } from "react";

import { SiteHeader } from "./site-header";

export function SiteLayout({ children, headerActions }: { children: ReactNode; headerActions?: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <SiteHeader actions={headerActions} />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[80rem] px-5 pt-28 pb-16 sm:px-8 lg:px-12 lg:pt-32">
        {children}
      </main>
    </div>
  );
}
