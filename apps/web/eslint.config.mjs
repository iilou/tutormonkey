import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";
import nextTypescript from "eslint-config-next/typescript";

const features = ["auth", "chat", "courses", "credits", "library", "notes", "profile", "quiz", "reader"];

const noCrossFeatureImports = features.map((feature) => ({
  target: `./src/features/${feature}`,
  from: "./src/features",
  except: [`./${feature}`],
  message: "Features must not import each other. Compose them in src/app instead.",
}));

const sharedFolders = ["./src/components", "./src/config", "./src/hooks", "./src/lib", "./src/testing", "./src/types", "./src/utils"];

const overComplexityLimit = [
  "src/features/chat/components/chat-panel.tsx",
  "src/features/chat/components/conversation-messages.tsx",
  "src/features/quiz/components/quiz-card.tsx",
];

export default defineConfig([
  ...next,
  ...nextTypescript,
  globalIgnores([".next/**", "next-env.d.ts", "public/pdfjs/**", "coverage/**"]),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          zones: [
            ...noCrossFeatureImports,
            {
              target: "./src/features",
              from: "./src/app",
              message: "Features must not import from the app layer.",
            },
            {
              target: sharedFolders,
              from: ["./src/features", "./src/app"],
              message: "Shared code must not import features or the app layer.",
            },
          ],
        },
      ],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      complexity: ["error", 15],
    },
  },
  {
    files: overComplexityLimit,
    rules: {
      complexity: ["error", 26],
    },
  },
  {
    files: ["src/**/__tests__/**", "src/**/*.test.{ts,tsx}", "src/testing/**"],
    rules: {
      "max-lines": "off",
      complexity: "off",
    },
  },
]);
