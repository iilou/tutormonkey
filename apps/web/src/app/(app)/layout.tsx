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
    <div className="min-h-dvh lg:grid lg:grid-cols-[13.75rem_minmax(0,1fr)]">
      <aside className="flex flex-wrap items-center justify-between gap-4 border-b bg-secondary px-4 py-4 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:justify-start lg:gap-18 lg:border-r lg:border-b-0 lg:px-3 lg:pt-7 lg:pb-5">
        <Link href={paths.home.getHref()} className="rounded-sm font-serif text-xl font-semibold lg:mx-2.5 lg:text-2xl">
          TutorMonkey
        </Link>
        <nav aria-label="Workspace" className="flex w-full gap-2 sm:ml-auto sm:w-auto lg:ml-0 lg:w-full lg:flex-col">
          <NavLink href={paths.library.getHref()} className="min-h-10 justify-start lg:w-full">Library</NavLink>
        </nav>
        <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t pt-3 lg:mt-auto lg:px-2">
          <ThemeSelect />
          <form action={signOut}>
            <AuthSubmitButton label="Sign out" pendingLabel="Signing out…" secondary />
          </form>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[76rem] px-5 py-8 sm:px-8 lg:px-10 lg:py-14 xl:px-14">
        {children}
      </main>
    </div>
  );
}
