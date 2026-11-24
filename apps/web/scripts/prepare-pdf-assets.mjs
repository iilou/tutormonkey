import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const manifest = require.resolve("pdfjs-dist/package.json");
const { version } = JSON.parse(readFileSync(manifest, "utf8"));
const destination = fileURLToPath(new URL(`../public/pdfjs/${version}/`, import.meta.url));

mkdirSync(destination, { recursive: true });
for (const name of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
  cpSync(join(dirname(manifest), name), join(destination, name), { recursive: true });
}
cpSync(join(dirname(manifest), "build/pdf.worker.min.mjs"), join(destination, "pdf.worker.min.mjs"));
