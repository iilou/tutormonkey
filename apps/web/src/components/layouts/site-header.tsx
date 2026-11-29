import Link from "next/link";

import { NavLink } from "@/components/layouts/nav-link";
import { ThemeSelect } from "@/components/layouts/theme-select";
import { paths } from "@/config/paths";

export function SiteHeader() {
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
        <ThemeSelect compact />
      </div>
    </header>
  );
}
