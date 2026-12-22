import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";
import nextTypescript from "eslint-config-next/typescript";

const features = ["annotations", "auth", "chat", "courses", "credits", "library", "profile", "quiz", "reader"];

const noCrossFeatureImports = features.map((feature) => ({
  target: `./src/features/${feature}`,
  from: "./src/features",
  except: [`./${feature}`],
  message: "Features must not import each other. Compose them in src/app instead.",
}));

const sharedFolders = ["./src/components", "./src/config", "./src/hooks", "./src/lib", "./src/testing", "./src/types", "./src/utils"];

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
      "max-lines": ["error", { max: 200, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ["src/**/__tests__/**", "src/**/*.test.{ts,tsx}", "src/testing/**"],
    rules: {
      "max-lines": "off",
    },
  },
]);
