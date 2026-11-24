import "server-only";

import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getAppOrigin, getSupabaseConfig } from "@/lib/supabase/config";

export function createAuthClient(cookieMethods: CookieMethodsServer) {
  const config = getSupabaseConfig();
  if (!config) {
    return null;
  }

  return createServerClient(config.url, config.key, {
    cookies: cookieMethods,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: getAppOrigin().startsWith("https:"),
      path: "/",
    },
    global: {
      fetch(input, init) {
        const timeout = AbortSignal.timeout(5000);
        const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
        return fetch(input, { ...init, signal, cache: "no-store", redirect: "error" });
      },
    },
  });
}

export async function createRequestAuthClient(
  { writable = false }: { writable?: boolean } = {},
) {
  const cookieStore = await cookies();
  return createAuthClient({
    getAll: () => cookieStore.getAll(),
    setAll(cookiesToSet) {
      // Proxy refreshes cookies before rendering Server Components.
      if (writable) {
        for (const { name, value, options } of cookiesToSet) {
          cookieStore.set(name, value, options);
        }
      }
    },
  });
}
