import type { Metadata } from "next";

import { CreditsSection } from "@/features/credits/components/credits-section";
import { getSignedInEmail, hasPasswordSignIn } from "@/lib/auth";

import { ProfileForm } from "./_components/profile-form";

export const metadata: Metadata = { title: "Profile | TutorMonkey" };

export default async function ProfilePage() {
  const account = {
    email: await getSignedInEmail(),
    hasPassword: await hasPasswordSignIn(),
  };

  return (
    <div className="flex flex-col gap-10">
      <h1 className="page-title">Your profile</h1>
      <div className="flex max-w-2xl min-w-0 flex-col gap-4">
        <ProfileForm account={account} />
        <CreditsSection />
      </div>
    </div>
  );
}
