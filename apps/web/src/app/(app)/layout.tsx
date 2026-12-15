import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { NavLink } from "@/components/layouts/nav-link";
import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { paths } from "@/config/paths";
import { signOut } from "@/features/auth/actions";
import { AuthSubmitButton } from "@/features/auth/components/auth-submit-button";
import { ProfileLink } from "@/features/profile/components/profile-link";
import { requireSignedIn } from "@/lib/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireSignedIn();

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[80rem] lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 z-10 flex items-center gap-4 border-b border-line bg-canvas px-6 py-3 lg:h-dvh lg:flex-col lg:items-stretch lg:gap-6 lg:border-b-0 lg:p-6 max-sm:gap-3 max-sm:px-4">
        <div className="flex items-center lg:h-8">
          <Link href={paths.home.getHref()} className="text-sm font-medium tracking-[-0.01em] text-fg">
            TutorMonkey
          </Link>
        </div>
        <nav aria-label="Workspace" className="flex gap-4 lg:flex-col lg:gap-1 max-sm:[&_span]:hidden">
          <NavLink href={paths.library.getHref()} number="01">
            Library
          </NavLink>
          <NavLink href={paths.courses.getHref()} number="02">
            Courses
          </NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2 lg:mt-auto lg:ml-0 lg:justify-between lg:gap-3">
          <ThemeToggle />
          <div className="flex items-center gap-2 lg:gap-3">
            <form action={signOut}>
              <AuthSubmitButton
                label="Sign out"
                pendingLabel="Signing out…"
                variant="outline"
                size="sm"
                compactIcon={<LogOut />}
                className="max-sm:w-7 max-sm:px-0 lg:h-8 lg:px-4"
              />
            </form>
            <ProfileLink className="lg:size-8 lg:px-0 lg:[&_[data-slot=avatar]]:size-8 lg:[&_[data-slot=profile-label]]:hidden" />
          </div>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="w-full min-w-0 px-6 py-8 sm:px-8 lg:px-12 lg:py-12">
        {children}
      </main>
    </div>
  );
}
