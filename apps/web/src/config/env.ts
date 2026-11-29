import { z } from "zod";

const EnvSchema = z.object({
  API_URL: z.url(),
  APP_URL: z.url(),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

export const env = EnvSchema.parse({
  API_URL: process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, ""),
  APP_URL: process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "http://localhost:3000",
  SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});
