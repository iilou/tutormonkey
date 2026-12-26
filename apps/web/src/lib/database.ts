import "server-only";

import { neon, neonConfig } from "@neondatabase/serverless";

import { serverEnv } from "@/config/server-env";

if (serverEnv.DATABASE_HTTP_URL) {
  neonConfig.fetchEndpoint = serverEnv.DATABASE_HTTP_URL;
}

export const sql = neon(serverEnv.DATABASE_URL);
