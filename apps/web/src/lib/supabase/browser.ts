import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { env } from "@/config/env";

let client: SupabaseClient | undefined;

export function getSupabaseBrowserClient() {
  client ??= createBrowserClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY);
  return client;
}

export async function getAccessToken() {
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  return data.session?.access_token ?? null;
}
