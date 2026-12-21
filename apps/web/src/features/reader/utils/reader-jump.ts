import type { DocumentLocation, FileType } from "@/types/api";
import { assertNever } from "@/utils/assert-never";
import { locationKindFor } from "@/utils/locations";

export type ReaderTarget = { page: number } | { offset: number; end?: number } | { slide: number };

export type ApplyReaderJump = (target: ReaderTarget, move: () => boolean) => void;

export function toReaderTarget(location: DocumentLocation): ReaderTarget {
  switch (location.kind) {
    case "pdf":
      return { page: location.page };
    case "slide":
      return { slide: location.slide };
    case "text":
      return { offset: location.start, end: location.end };
    default:
      return assertNever(location);
  }
}

export function startingJump(location: DocumentLocation | null, fileType: FileType): ReaderTarget | null {
  if (location && location.kind === locationKindFor(fileType)) {
    return toReaderTarget(location);
  }
  return null;
}
