import type { ReactNode } from "react";

import { SiteLayout } from "@/components/layouts/site-layout";
import { signOut } from "@/features/auth/actions";
import { CreditPill } from "@/features/credits/components/credit-pill";
import { CreditRow } from "@/features/credits/components/credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import { getSignedInUserId } from "@/lib/auth";

import { SignedOutActions } from "./_components/signed-out-actions";

export default async function SiteGroupLayout({ children }: { children: ReactNode }) {
  const userId = await getSignedInUserId();
  let headerActions: ReactNode = <SignedOutActions />;
  if (userId) {
    headerActions = (
      <>
        <CreditPill />
        <ProfileMenu signOutAction={signOut} creditRow={<CreditRow />} />
      </>
    );
  }

  return <SiteLayout headerActions={headerActions}>{children}</SiteLayout>;
}
