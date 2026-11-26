import type { ReadingPosition } from "./types";

const number = new Intl.NumberFormat("en");

export function readingPositionLabel(position: ReadingPosition | null) {
  if (!position) return "No saved position";
  return "page" in position ? `Page ${number.format(position.page)}` : `Offset ${number.format(position.offset)}`;
}
