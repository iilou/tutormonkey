import { type NextRequest, NextResponse } from "next/server";

import { getAppOrigin } from "@/lib/supabase/config";
import { createRequestAuthClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  let destination = "/sign-in?error=oauth";
  if (code) {
    const supabase = await createRequestAuthClient({ writable: true });
    if (supabase) {
      const flowId = request.nextUrl.searchParams.get("sb_flow_id") ?? undefined;
      const { data, error } = await supabase.auth.exchangeCodeForSession(code, { flowId });
      if (!error && data.session) {
        destination = "/dashboard";
      }
    }
  }
  return NextResponse.redirect(new URL(destination, getAppOrigin()), {
    status: 303,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
