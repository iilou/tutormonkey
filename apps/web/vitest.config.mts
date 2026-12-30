import { basename } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";

const imageImportsLikeNext: Plugin = {
  name: "image-imports-like-next",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".webp")) {
      return null;
    }
    return `export default ${JSON.stringify({ src: `/${basename(id)}`, width: 1, height: 1 })}`;
  },
};

export default defineConfig({
  plugins: [react(), imageImportsLikeNext],
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/testing/setup-tests.ts",
    include: ["src/**/*.test.{ts,tsx}"],
    env: {
      NEXT_PUBLIC_API_URL: "http://api.test",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    },
  },
});
