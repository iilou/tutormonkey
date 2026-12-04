"use server";

import { redirect } from "next/navigation";

import { env } from "@/config/env";
import { paths } from "@/config/paths";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function signInWithGoogle() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL(paths.authCallback.getHref(), env.APP_URL).href,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data.url) {
    redirect(paths.signIn.getHref("oauth"));
  }
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(paths.signIn.getHref());
}
