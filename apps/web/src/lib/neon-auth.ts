import "server-only";

import { createNeonAuth } from "@neon/auth/next/server";

import { serverEnv } from "@/config/server-env";

export const neonAuth = createNeonAuth({
  baseUrl: serverEnv.NEON_AUTH_BASE_URL,
  cookies: {
    secret: serverEnv.NEON_AUTH_COOKIE_SECRET,
  },
});
