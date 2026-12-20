import type { ReactNode } from "react";

import { SiteHeader } from "@/components/layouts/site-header";
import { signOut } from "@/features/auth/actions";
import { CreditPill } from "@/features/credits/components/credit-pill";
import { CreditRow } from "@/features/credits/components/credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import { requireSignedIn } from "@/lib/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireSignedIn();

  const headerActions = (
    <>
      <CreditPill />
      <ProfileMenu signOutAction={signOut} creditRow={<CreditRow />} />
    </>
  );

  return (
    <div className="min-h-dvh">
      <SiteHeader links={["library", "courses"]} actions={headerActions} />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[80rem] min-w-0 px-5 pt-28 pb-16 sm:px-8 lg:px-12 lg:pt-32"
      >
        {children}
      </main>
    </div>
  );
}
