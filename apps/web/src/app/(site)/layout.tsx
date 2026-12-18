import type { ReactNode } from "react";

import { SiteLayout } from "@/components/layouts/site-layout";
import { signOut } from "@/features/auth/actions";
import { ChatCreditRow } from "@/features/credits/components/chat-credit-row";
import { ProfileMenu } from "@/features/profile/components/profile-menu";
import { getSignedInUserId } from "@/lib/auth";

export default async function SiteGroupLayout({ children }: { children: ReactNode }) {
  const userId = await getSignedInUserId();
  let headerActions: ReactNode = null;
  if (userId) {
    headerActions = <ProfileMenu signOutAction={signOut} creditRow={<ChatCreditRow />} />;
  }

  return <SiteLayout headerActions={headerActions}>{children}</SiteLayout>;
}
