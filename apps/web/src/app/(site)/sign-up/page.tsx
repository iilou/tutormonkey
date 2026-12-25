import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import { SignUpCard } from "@/features/auth/components/sign-up-card";
import { getSignedInUserId } from "@/lib/auth";

export const metadata: Metadata = { title: "Create account | TutorMonkey" };

export default async function SignUpPage() {
  if (await getSignedInUserId()) {
    redirect(paths.library.getHref());
  }

  return <SignUpCard />;
}
