import type { ReactNode } from "react";

import { SiteHeader } from "./site-header";

export function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        {children}
      </main>
    </>
  );
}
