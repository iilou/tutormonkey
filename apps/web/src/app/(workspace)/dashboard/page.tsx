import type { Metadata } from "next";
import { Suspense } from "react";

import { DashboardOverview } from "@/features/dashboard/dashboard-overview";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Dashboard | TutorMonkey" };

export default async function DashboardPage() {
  const { accessToken } = await requireSession();

  return (
    <div className="space-y-8 lg:space-y-10">
      <header className="lg:min-h-21">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.5rem]">Your reading space</h1>
      </header>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading dashboard…</p>}>
        <DashboardOverview accessToken={accessToken} />
      </Suspense>
    </div>
  );
}
