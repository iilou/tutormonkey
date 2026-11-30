import Link from "next/link";
import type { ReactNode } from "react";

import { NavLink } from "@/components/layouts/nav-link";
import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { paths } from "@/config/paths";
import { signOut } from "@/features/auth/actions";
import { AuthSubmitButton } from "@/features/auth/components/auth-submit-button";
import { requireSignedIn } from "@/lib/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireSignedIn();

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[80rem] lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="flex flex-wrap items-center justify-between gap-3 bg-canvas px-6 py-3 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:justify-start lg:gap-6 lg:p-6">
        <div className="flex items-center lg:h-8">
          <Link href={paths.home.getHref()} className="text-sm font-medium tracking-[-0.01em] text-fg">
            TutorMonkey
          </Link>
        </div>
        <nav aria-label="Workspace" className="flex gap-4 sm:ml-auto lg:ml-0 lg:flex-col lg:gap-1">
          <NavLink href={paths.library.getHref()} number="01">
            Library
          </NavLink>
        </nav>
        <div className="flex w-full items-center justify-between gap-3 lg:mt-auto">
          <ThemeToggle />
          <form action={signOut}>
            <AuthSubmitButton label="Sign out" pendingLabel="Signing out…" variant="outline" />
          </form>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="w-full min-w-0 px-6 py-8 sm:px-8 lg:px-12 lg:py-12">
        {children}
      </main>
    </div>
  );
}
