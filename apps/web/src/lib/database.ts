import "server-only";

import { neon } from "@neondatabase/serverless";

import { serverEnv } from "@/config/server-env";

export const sql = neon(serverEnv.DATABASE_URL);
