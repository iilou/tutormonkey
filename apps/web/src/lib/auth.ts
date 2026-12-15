import "server-only";

import { redirect } from "next/navigation";

import { paths } from "@/config/paths";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getSignedInUserId() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const isSignedIn = !error && data?.claims.role === "authenticated";
  if (!isSignedIn) {
    return null;
  }
  return data.claims.sub;
}

export async function getSignedInEmail() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims.email;
  if (typeof email !== "string") {
    return null;
  }
  return email;
}

export async function requireSignedIn() {
  const userId = await getSignedInUserId();
  if (!userId) {
    redirect(paths.signIn.getHref());
  }
  return userId;
}
