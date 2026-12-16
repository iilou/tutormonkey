import type { DocumentLocation, FileType } from "@/types/api";
import { locationKindFor } from "@/utils/locations";

export type ReaderTarget = { page: number } | { offset: number; end?: number } | { slide: number };

export type ApplyReaderJump = (target: ReaderTarget, move: () => boolean) => void;

export function toReaderTarget(location: DocumentLocation): ReaderTarget {
  if (location.kind === "pdf") {
    return { page: location.page };
  }
  if (location.kind === "slide") {
    return { slide: location.slide };
  }
  return { offset: location.start, end: location.end };
}

export function startingJump(location: DocumentLocation | null, fileType: FileType): ReaderTarget | null {
  if (location && location.kind === locationKindFor(fileType)) {
    return toReaderTarget(location);
  }
  return null;
}
