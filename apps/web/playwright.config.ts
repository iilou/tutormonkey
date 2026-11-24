import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL,
    channel: "chrome",
  },
  webServer: {
    command: "pnpm dev --port 3100",
    url: `${baseURL}/sign-in`,
    env: {
      APP_URL: baseURL,
      SUPABASE_URL: "http://127.0.0.1:3101",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_playwright_fixture",
      TUTORMONKEY_API_URL: "http://127.0.0.1:3101",
    },
  },
});
