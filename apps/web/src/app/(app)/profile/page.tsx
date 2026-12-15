import type { Metadata } from "next";

import { AvatarEditor } from "@/features/profile/components/avatar-editor";
import { getSignedInEmail } from "@/lib/auth";

import { ProfileForm } from "./_components/profile-form";

export const metadata: Metadata = { title: "Profile | TutorMonkey" };

export default async function ProfilePage() {
  const email = await getSignedInEmail();

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl tracking-[-0.02em]">Profile</h1>
      <div className="grid gap-8 md:grid-cols-[8rem_minmax(0,1fr)] md:gap-12">
        <AvatarEditor />
        <div className="max-w-md min-w-0">
          <ProfileForm currentEmail={email} />
        </div>
      </div>
    </div>
  );
}
