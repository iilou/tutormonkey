import Link from "next/link";

import { NavLink } from "@/components/layout/nav-link";
import { ThemeSelect } from "@/components/layout/theme-select";

export function SiteHeader() {
  return (
    <header className="border-b bg-secondary">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/" className="rounded-sm font-semibold tracking-tight">
            TutorMonkey
          </Link>
          <nav aria-label="Main">
            <NavLink href="/dashboard">Library</NavLink>
          </nav>
        </div>
        <ThemeSelect />
      </div>
    </header>
  );
}
