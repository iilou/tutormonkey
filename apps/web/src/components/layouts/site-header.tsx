import type { ReactNode } from "react";

import { MainNav } from "@/components/layouts/main-nav";
import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { Wordmark } from "@/components/layouts/wordmark";

type SiteHeaderProps = {
  actions?: ReactNode;
  hasNav?: boolean;
};

export function SiteHeader({ actions, hasNav = true }: SiteHeaderProps) {
  let headerActions = actions;
  if (!actions) {
    headerActions = <ThemeToggle />;
  }

  return (
    <header className="fixed inset-x-0 top-(--visible-top,0px) z-30 bg-linear-to-b from-canvas from-40% to-transparent">
      <div className="mx-auto grid h-16 max-w-[80rem] grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 sm:px-8 lg:px-12">
        <div className="flex min-w-0 items-center">
          <Wordmark />
        </div>
        {hasNav && <MainNav />}
        <div className="col-start-3 flex min-w-0 items-center justify-end gap-2">{headerActions}</div>
      </div>
    </header>
  );
}
