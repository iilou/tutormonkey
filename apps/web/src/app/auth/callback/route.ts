import { type NextRequest, NextResponse } from "next/server";

import { env } from "@/config/env";
import { paths } from "@/config/paths";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  let destination = paths.signIn.getHref("oauth");

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      destination = paths.library.getHref();
    }
  }

  return NextResponse.redirect(new URL(destination, env.APP_URL), {
    status: 303,
    headers: { "Referrer-Policy": "no-referrer" },
  });
}
