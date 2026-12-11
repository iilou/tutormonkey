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
cpSync(join(dirname(manifest), "build/pdf.min.mjs"), join(destination, "pdf.min.mjs"));

const fontDestination = fileURLToPath(new URL("../public/fonts/", import.meta.url));
mkdirSync(fontDestination, { recursive: true });
for (const family of ["carlito", "caladea"]) {
  const fontFiles = join(dirname(require.resolve(`@fontsource/${family}/package.json`)), "files");
  for (const weight of ["400", "700"]) {
    cpSync(join(fontFiles, `${family}-latin-${weight}-normal.woff2`), join(fontDestination, `${family}-${weight}.woff2`));
  }
}
