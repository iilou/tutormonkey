import type { ReactNode } from "react";

import { SiteHeader } from "./site-header";

type SiteLayoutProps = {
  children: ReactNode;
  headerActions?: ReactNode;
  hasNav?: boolean;
};

export function SiteLayout({ children, headerActions, hasNav }: SiteLayoutProps) {
  return (
    <div className="min-h-dvh">
      <SiteHeader actions={headerActions} hasNav={hasNav} />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[80rem] px-5 pt-28 pb-16 sm:px-8 lg:px-12 lg:pt-32">
        {children}
      </main>
    </div>
  );
}
