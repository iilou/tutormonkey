import { GraduationCap, Library } from "lucide-react";
import type { ReactNode } from "react";

import { NavLink } from "@/components/layouts/nav-link";
import { Wordmark } from "@/components/layouts/wordmark";
import { paths } from "@/config/paths";
import { signOut } from "@/features/auth/actions";
import { CreditRow } from "@/features/credits/components/credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import { requireSignedIn } from "@/lib/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireSignedIn();

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[80rem] lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="sticky top-0 z-10 flex items-center gap-4 border-b border-line bg-canvas px-6 py-3 lg:h-dvh lg:flex-col lg:items-stretch lg:gap-8 lg:border-b-0 lg:p-6 max-sm:gap-3 max-sm:px-4">
        <div className="flex items-center lg:h-10 lg:px-3">
          <Wordmark />
        </div>
        <nav aria-label="Workspace" className="flex gap-1 lg:flex-col">
          <NavLink href={paths.library.getHref()} icon={<Library />}>
            Library
          </NavLink>
          <NavLink href={paths.courses.getHref()} icon={<GraduationCap />}>
            Courses
          </NavLink>
        </nav>
        <div className="ml-auto flex min-w-0 items-center lg:mt-auto lg:ml-0">
          <ProfileMenu signOutAction={signOut} creditRow={<CreditRow />} isWide />
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="w-full min-w-0 px-6 py-8 sm:px-8 lg:px-12 lg:py-12">
        {children}
      </main>
    </div>
  );
}
