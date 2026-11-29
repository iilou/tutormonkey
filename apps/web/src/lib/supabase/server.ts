import "server-only";

import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";

import { env } from "@/config/env";

export function createSupabaseClientWithCookies(cookieMethods: CookieMethodsServer) {
  return createServerClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    cookies: cookieMethods,
    cookieOptions: {
      sameSite: "lax",
      secure: env.APP_URL.startsWith("https:"),
      path: "/",
    },
  });
}

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createSupabaseClientWithCookies({
    getAll: () => cookieStore.getAll(),
    setAll(cookiesToSet) {
      try {
        for (const { name, value, options } of cookiesToSet) {
          cookieStore.set(name, value, options);
        }
      } catch {
        return;
      }
    },
  });
}
