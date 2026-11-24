"use server";

import { redirect } from "next/navigation";

import { getAppOrigin } from "@/lib/supabase/config";
import { createRequestAuthClient } from "@/lib/supabase/server";

export async function signInWithGoogle() {
  const supabase = await createRequestAuthClient({ writable: true });
  if (!supabase) {
    redirect("/sign-in?error=unavailable");
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL("/auth/callback", getAppOrigin()).href,
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) {
    redirect("/sign-in?error=oauth");
  }
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createRequestAuthClient({ writable: true });
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      redirect("/sign-in?error=sign-out");
    }
  }
  redirect("/sign-in");
}
