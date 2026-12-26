import "server-only";

import { z } from "zod";

const ServerEnvSchema = z.object({
  NEON_AUTH_BASE_URL: z.url(),
  NEON_AUTH_COOKIE_SECRET: z.string().min(32),
  DATABASE_URL: z.string().startsWith("postgres"),
  DATABASE_HTTP_URL: z.url().optional(),
});

export const serverEnv = ServerEnvSchema.parse({
  NEON_AUTH_BASE_URL: process.env.NEON_AUTH_BASE_URL,
  NEON_AUTH_COOKIE_SECRET: process.env.NEON_AUTH_COOKIE_SECRET,
  DATABASE_URL: process.env.DATABASE_URL,
  DATABASE_HTTP_URL: process.env.DATABASE_HTTP_URL,
});
