import { type NextRequest, NextResponse } from "next/server";

import { env } from "@/config/env";
import { paths } from "@/config/paths";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const isPasswordReset = request.nextUrl.searchParams.get("next") === paths.resetPassword.getHref();

  let destination = paths.signIn.getHref("link");
  let successDestination = paths.library.getHref();
  if (isPasswordReset) {
    destination = paths.forgotPassword.getHref("expired");
    successDestination = paths.resetPassword.getHref();
  }

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      destination = successDestination;
    }
  }

  return NextResponse.redirect(new URL(destination, env.APP_URL), {
    status: 303,
    headers: { "Referrer-Policy": "no-referrer" },
  });
}
