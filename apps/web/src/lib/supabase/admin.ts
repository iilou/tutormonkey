import "server-only";

import { createClient } from "@supabase/supabase-js";

import { env } from "@/config/env";
import { serverEnv } from "@/config/server-env";

export function createSupabaseAdminClient() {
  return createClient(env.SUPABASE_URL, serverEnv.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
