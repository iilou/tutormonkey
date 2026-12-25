import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import { SignInCard } from "@/features/auth/components/sign-in-card";
import { getSignedInUserId } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in | TutorMonkey" };

const errorMessages: Record<string, string> = {
  oauth: "Google sign-in didn’t finish. Try again.",
};

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await getSignedInUserId()) {
    redirect(paths.library.getHref());
  }

  const { error } = await searchParams;
  let errorMessage: string | undefined;
  if (typeof error === "string") {
    errorMessage = errorMessages[error];
  }

  return <SignInCard errorMessage={errorMessage} />;
}
