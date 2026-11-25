export type ReaderLocation =
  | { kind: "pdf"; page: number }
  | { kind: "text"; start: number; end: number };

export type ReaderPassage = ReaderLocation & { text: string };

// Preview limits in UTF-16 units. Inference will enforce its own model-specific token limits.
export const READER_EXCERPT_LENGTH = 2_000;
export const SELECTION_LENGTH_LIMIT = 6_000;
export const SELECTION_COUNT_LIMIT = 24;

export function readerLocationLabel(location: ReaderLocation) {
  return location.kind === "pdf" ? `Page ${location.page}` : `Text offsets ${location.start}–${location.end}`;
}

export function excerpt(text: string, offset: number): ReaderPassage | null {
  let start = Math.min(offset, text.length);
  if (/[\uDC00-\uDFFF]/.test(text.charAt(start))) start--;
  const passage = text.slice(start, start + READER_EXCERPT_LENGTH).replace(/[\uD800-\uDBFF]$/, "");
  return passage.trim() ? { kind: "text", start, end: start + passage.length, text: passage } : null;
}
