export type DocumentLocation =
  | { kind: "pdf"; page: number }
  | { kind: "text"; start: number; end: number };

export type DocumentPassage = DocumentLocation & { text: string };

export type ReadingPosition = { page: number } | { offset: number };

const number = new Intl.NumberFormat("en");

export function documentLocationLabel(location: DocumentLocation) {
  return location.kind === "pdf" ? `Page ${location.page}` : `Text offsets ${location.start}–${location.end}`;
}

export function readingPositionLabel(position: ReadingPosition | null) {
  if (!position) return "No saved position";
  return "page" in position ? `Page ${number.format(position.page)}` : `Offset ${number.format(position.offset)}`;
}
