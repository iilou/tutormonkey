import { fileTypes } from "@/config/file-types";
import type { DocumentLocation, FileType } from "@/types/api";
import { assertNever } from "@/utils/assert-never";

export function locationKindFor(fileType: FileType) {
  return fileTypes[fileType].locationKind;
}

export function pageLocation(fileType: FileType, page: number): DocumentLocation {
  switch (fileType) {
    case "pdf":
      return { kind: "pdf", page };
    case "slides":
      return { kind: "slide", slide: page };
    default:
      return assertNever(fileType);
  }
}

export function locationLabel(location: DocumentLocation) {
  switch (location.kind) {
    case "pdf":
      return `Page ${location.page}`;
    case "slide":
      return `Slide ${location.slide}`;
    default:
      return assertNever(location);
  }
}

export function shortLocationLabel(location: DocumentLocation) {
  switch (location.kind) {
    case "pdf":
      return `P${location.page}`;
    case "slide":
      return `S${location.slide}`;
    default:
      return assertNever(location);
  }
}

export function pageKeycapLabel(location: DocumentLocation) {
  switch (location.kind) {
    case "pdf":
      return `p ${location.page}`;
    case "slide":
      return `s ${location.slide}`;
    default:
      return assertNever(location);
  }
}

type SearchParams = Record<string, string | string[] | undefined>;

export function parseSourceLocation(params: SearchParams): DocumentLocation | null {
  const page = readPositiveInteger(params.sourcePage);
  if (page !== null && page >= 1) {
    return { kind: "pdf", page };
  }

  const slide = readPositiveInteger(params.sourceSlide);
  if (slide !== null && slide >= 1) {
    return { kind: "slide", slide };
  }

  return null;
}

export function parseConversationId(params: SearchParams): string | null {
  return readFirst(params.conversation);
}

export function parseChatCourseId(params: SearchParams): string | null {
  return readFirst(params.chatCourse);
}

function readFirst(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return value[0] || null;
  }
  return value || null;
}

function readPositiveInteger(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^\d{1,15}$/.test(value)) {
    return null;
  }
  return Number(value);
}
