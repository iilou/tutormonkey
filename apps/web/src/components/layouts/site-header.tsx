import Link from "next/link";
import type { ReactNode } from "react";

import { NavLink } from "@/components/layouts/nav-link";
import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { paths } from "@/config/paths";

export function SiteHeader({ actions }: { actions?: ReactNode }) {
  let headerActions = actions;
  if (!actions) {
    headerActions = <ThemeToggle />;
  }

  return (
    <header className="border-b border-line bg-canvas">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex items-center gap-4">
          <Link href={paths.home.getHref()} className="text-sm font-medium tracking-[-0.01em] text-fg">
            TutorMonkey
          </Link>
          <nav aria-label="Main" className="border-s border-line ps-3">
            <NavLink href={paths.library.getHref()}>Library</NavLink>
          </nav>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          {headerActions}
        </div>
      </div>
    </header>
  );
}
