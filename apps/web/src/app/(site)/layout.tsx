import type { ReactNode } from "react";

import { SiteLayout } from "@/components/layouts/site-layout";
import { ProfileLink } from "@/features/profile/components/profile-link";
import { getSignedInUserId } from "@/lib/auth";

export default async function SiteGroupLayout({ children }: { children: ReactNode }) {
  const userId = await getSignedInUserId();
  let headerActions: ReactNode = null;
  if (userId) {
    headerActions = <ProfileLink />;
  }

  return <SiteLayout headerActions={headerActions}>{children}</SiteLayout>;
}
