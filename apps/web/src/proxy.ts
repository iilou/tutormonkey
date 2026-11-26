import type { SetAllCookies } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

import { createAuthClient } from "@/lib/supabase/server";

export async function proxy(request: NextRequest) {
  if (request.method !== "GET" || request.cookies.size === 0) {
    return NextResponse.next();
  }

  const writes: Parameters<SetAllCookies>[0] = [];
  const headers = new Headers();
  const auth = createAuthClient({
    getAll: () => request.cookies.getAll(),
    setAll(cookiesToSet, cacheHeaders) {
      for (const { name, value } of cookiesToSet) {
        request.cookies.set(name, value);
      }
      writes.push(...cookiesToSet);
      for (const [name, value] of Object.entries(cacheHeaders)) {
        headers.set(name, value);
      }
    },
  });
  await auth?.auth.getClaims();

  const response = NextResponse.next({ request });
  for (const { name, value, options } of writes) {
    response.cookies.set(name, value, options);
  }
  for (const [name, value] of headers) {
    response.headers.set(name, value);
  }
  return response;
}

export const config = {
  matcher: ["/", "/dashboard/:path*", "/library", "/sign-in", "/api/documents/:path*"],
};
