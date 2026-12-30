import type { ReactNode } from "react";

import { SiteLayout } from "@/components/layouts/site-layout";
import { signOut } from "@/features/auth/actions";
import { CreditPill } from "@/features/credits/components/credit-pill";
import { CreditRow } from "@/features/credits/components/credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import { getSignedInUserId } from "@/lib/auth";

export default async function SiteGroupLayout({ children }: { children: ReactNode }) {
  const userId = await getSignedInUserId();
  const isSignedIn = userId !== null;
  let headerActions: ReactNode;
  if (isSignedIn) {
    headerActions = (
      <>
        <CreditPill />
        <ProfileMenu signOutAction={signOut} creditRow={<CreditRow />} />
      </>
    );
  }

  return (
    <SiteLayout headerActions={headerActions} hasNav={isSignedIn}>
      {children}
    </SiteLayout>
  );
}
