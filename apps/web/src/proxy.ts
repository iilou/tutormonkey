import { type NextRequest, NextResponse } from "next/server";

import { createSupabaseClientWithCookies } from "@/lib/supabase/server";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createSupabaseClientWithCookies({
    getAll: () => request.cookies.getAll(),
    setAll(cookiesToSet) {
      for (const { name, value } of cookiesToSet) {
        request.cookies.set(name, value);
      }
      response = NextResponse.next({ request });
      for (const { name, value, options } of cookiesToSet) {
        response.cookies.set(name, value, options);
      }
    },
  });
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  matcher: ["/", "/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/library", "/documents/:path*"],
};
