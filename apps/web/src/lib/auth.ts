import "server-only";

import { redirect } from "next/navigation";

import { getSupabaseConfig } from "@/lib/supabase/config";
import { createRequestAuthClient } from "@/lib/supabase/server";

export async function getVerifiedSession({ writable = false } = {}) {
  const supabase = await createRequestAuthClient({ writable });
  const config = getSupabaseConfig();
  if (!supabase || !config) {
    return null;
  }

  // The session supplies the raw bearer token. Claims verification establishes identity.
  const { data: { session } } = await supabase.auth.getSession();
  const accessToken = session?.access_token;
  if (!accessToken) {
    return null;
  }

  const { data, error } = await supabase.auth.getClaims(accessToken);
  const claims = data?.claims;
  if (
    error ||
    !claims?.sub ||
    claims.iss !== `${config.url}/auth/v1` ||
    claims.role !== "authenticated" ||
    ![claims.aud].flat().includes("authenticated")
  ) {
    return null;
  }

  return { userId: claims.sub, accessToken };
}

export async function requireSession() {
  const session = await getVerifiedSession();
  if (!session) {
    redirect("/sign-in");
  }
  return session;
}
