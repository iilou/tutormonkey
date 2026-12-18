import Link from "next/link";
import type { ReactNode } from "react";

import { NavLink } from "@/components/layouts/nav-link";
import { Tabs } from "@/components/ui/tabs";
import { paths } from "@/config/paths";
import { signOut } from "@/features/auth/actions";
import { ChatCreditRow } from "@/features/credits/components/chat-credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import { requireSignedIn } from "@/lib/auth";

const WORKSPACE_TABS = [
  { id: "library" as const, label: "Library" },
  { id: "courses" as const, label: "Courses" },
];

const WORKSPACE_HREFS = {
  library: paths.library.getHref(),
  courses: paths.courses.getHref(),
};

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
        <Tabs
          label="Workspace"
          orientation="vertical"
          tabs={WORKSPACE_TABS}
          hrefs={WORKSPACE_HREFS}
          className="hidden gap-2 lg:flex lg:border-t lg:border-line lg:pt-6"
        />
        <nav aria-label="Workspace" className="flex gap-1 lg:hidden">
          <NavLink href={WORKSPACE_HREFS.library}>Library</NavLink>
          <NavLink href={WORKSPACE_HREFS.courses}>Courses</NavLink>
        </nav>
        <div className="ml-auto flex min-w-0 items-center lg:mt-auto lg:ml-0 lg:border-t lg:border-line lg:pt-6">
          <ProfileMenu signOutAction={signOut} creditRow={<ChatCreditRow />} />
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className="w-full min-w-0 px-6 py-8 sm:px-8 lg:px-12 lg:py-12">
        {children}
      </main>
    </div>
  );
}
