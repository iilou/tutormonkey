import "server-only";

import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import { neonAuth } from "@/lib/neon-auth";

export async function getSignedInUserId() {
  const user = await getSignedInUser();
  return user?.id ?? null;
}

export async function getSignedInEmail() {
  const user = await getSignedInUser();
  return user?.email ?? null;
}

export async function hasPasswordSignIn() {
  const { data } = await neonAuth.listAccounts();
  const accounts = data ?? [];
  return accounts.some((account) => account.providerId === "credential");
}

export async function requireSignedIn() {
  const userId = await getSignedInUserId();
  if (!userId) {
    redirect(paths.signIn.getHref());
  }
  return userId;
}

async function getSignedInUser() {
  const { data } = await neonAuth.getSession();
  return data?.user ?? null;
}
