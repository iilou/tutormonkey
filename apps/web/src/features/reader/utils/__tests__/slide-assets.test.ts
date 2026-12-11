import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { SLIDE_PDFJS } from "../slide-assets";

test("points the EMF fallback at the installed pdf.js version", () => {
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("pdfjs-dist/package.json");
  const { version } = JSON.parse(readFileSync(manifest, "utf8"));

  expect(SLIDE_PDFJS).toEqual({
    moduleUrl: `/pdfjs/${version}/pdf.min.mjs`,
    workerUrl: `/pdfjs/${version}/pdf.worker.min.mjs`,
  });
});
