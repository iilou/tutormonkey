import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3100";
const documentTests = /(?:auth|dashboard|library|uploads|reader|deletion|chat)\.spec\.ts$/;

export default defineConfig({
  testDir: "./tests",
  projects: [
    { name: "web", testIgnore: documentTests },
    // Next.js points to a fixed loopback port. Each test starts a fresh fixture there.
    { name: "documents", testMatch: documentTests, workers: 1 },
  ],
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
