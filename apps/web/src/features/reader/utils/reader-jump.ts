import type { Bookmark, DocumentLocation, FileType } from "@/types/api";
import { assertNever } from "@/utils/assert-never";
import { locationKindFor, pageLocation } from "@/utils/locations";

export type ReaderTarget = { page: number; offset?: number } | { slide: number; offset?: number };

export type ApplyReaderJump = (target: ReaderTarget, move: () => boolean) => void;

export function toReaderTarget(location: DocumentLocation): ReaderTarget {
  switch (location.kind) {
    case "pdf":
      return { page: location.page };
    case "slide":
      return { slide: location.slide };
    default:
      return assertNever(location);
  }
}

export function bookmarkTarget(bookmark: Bookmark, fileType: FileType): ReaderTarget {
  return { ...toReaderTarget(pageLocation(fileType, bookmark.page)), offset: bookmark.page_offset };
}

export function startingJump(location: DocumentLocation | null, fileType: FileType): ReaderTarget | null {
  if (location && location.kind === locationKindFor(fileType)) {
    return toReaderTarget(location);
  }
  return null;
}
