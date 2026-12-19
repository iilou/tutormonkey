import { z } from "zod";

const EnvSchema = z.object({
  API_URL: z.url(),
  APP_URL: z.url(),
});

export const env = EnvSchema.parse({
  API_URL: process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, ""),
  APP_URL: process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "http://localhost:3000",
});
