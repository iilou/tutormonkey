import type { FontFaceConfig, PdfjsConfig } from "@aiden0z/pptx-renderer";

const PDFJS_VERSION = "6.5.438";
const pdfjsAssets = `/pdfjs/${PDFJS_VERSION}`;

export const SLIDE_PDFJS: PdfjsConfig = {
  moduleUrl: `${pdfjsAssets}/pdf.min.mjs`,
  workerUrl: `${pdfjsAssets}/pdf.worker.min.mjs`,
};

export const SLIDE_FONT_FACES: readonly FontFaceConfig[] = [
  { family: "Calibri", source: "url(/fonts/carlito-400.woff2)", descriptors: { weight: "400" } },
  { family: "Calibri", source: "url(/fonts/carlito-700.woff2)", descriptors: { weight: "700" } },
  { family: "Cambria", source: "url(/fonts/caladea-400.woff2)", descriptors: { weight: "400" } },
  { family: "Cambria", source: "url(/fonts/caladea-700.woff2)", descriptors: { weight: "700" } },
];
