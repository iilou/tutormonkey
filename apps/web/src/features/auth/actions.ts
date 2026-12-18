"use server";

import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import { neonAuth } from "@/lib/neon-auth";

export async function signOut() {
  await neonAuth.signOut();
  redirect(paths.signIn.getHref());
}
