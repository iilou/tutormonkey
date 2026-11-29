import Link from "next/link";
import type { ReactNode } from "react";

import { NavLink } from "@/components/layouts/nav-link";
import { ThemeSelect } from "@/components/layouts/theme-select";
import { paths } from "@/config/paths";
import { signOut } from "@/features/auth/actions";
import { AuthSubmitButton } from "@/features/auth/components/auth-submit-button";
import { requireSignedIn } from "@/lib/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireSignedIn();

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:justify-start lg:gap-0 lg:border-e lg:border-b-0 lg:p-0">
        <div className="flex items-center lg:h-14 lg:border-b lg:border-line lg:px-5">
          <Link href={paths.home.getHref()} className="text-sm font-medium tracking-[-0.01em] text-fg">
            TutorMonkey
          </Link>
        </div>
        <nav aria-label="Workspace" className="flex gap-1 sm:ml-auto lg:ml-0 lg:flex-col lg:px-3 lg:py-4">
          <NavLink href={paths.library.getHref()} number="01" className="lg:w-full">
            Library
          </NavLink>
        </nav>
        <div className="flex w-full items-center justify-between gap-3 border-t border-line pt-3 lg:mt-auto lg:px-5 lg:py-4">
          <ThemeSelect compact />
          <form action={signOut}>
            <AuthSubmitButton label="Sign out" pendingLabel="Signing out…" variant="ghost" />
          </form>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[76rem] min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
        {children}
      </main>
    </div>
  );
}
