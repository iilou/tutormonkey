import type { DocumentLocation, FileType, ReadingPosition } from "@/types/api";
import { locationKindFor } from "@/utils/locations";

export type ReaderTarget = { page: number } | { offset: number; end?: number } | { slide: number };

export type ApplyReaderJump = (target: ReaderTarget, move: () => ReadingPosition | null) => void;

export type ReaderJump = { target: ReaderTarget; returning?: true };

export function toReaderTarget(location: DocumentLocation): ReaderTarget {
  if (location.kind === "pdf") {
    return { page: location.page };
  }
  if (location.kind === "slide") {
    return { slide: location.slide };
  }
  return { offset: location.start, end: location.end };
}

export function startingJump(location: DocumentLocation | null, fileType: FileType): ReaderJump | null {
  if (location && location.kind === locationKindFor(fileType)) {
    return { target: toReaderTarget(location) };
  }
  return null;
}
