import type { DocumentPassage } from "@/lib/document-location";

export const READER_EXCERPT_LENGTH = 2_000;

export function excerpt(text: string, offset: number): DocumentPassage | null {
  let start = Math.min(offset, text.length);
  if (/[\uDC00-\uDFFF]/.test(text.charAt(start))) start--;
  const passage = text.slice(start, start + READER_EXCERPT_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
  return passage.trim() ? { kind: "text", start, end: start + passage.length, text: passage } : null;
}
