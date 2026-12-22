import { fileTypes } from "@/config/file-types";
import type { DocumentLocation, FileType } from "@/types/api";
import { assertNever } from "@/utils/assert-never";

export function locationKindFor(fileType: FileType) {
  return fileTypes[fileType].locationKind;
}

export function locationLabel(location: DocumentLocation) {
  switch (location.kind) {
    case "pdf":
      return `Page ${location.page}`;
    case "slide":
      return `Slide ${location.slide}`;
    case "text":
      return `Text offsets ${location.start}–${location.end}`;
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
    case "text":
      return locationLabel(location);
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
    case "text":
      return null;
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

  const start = readPositiveInteger(params.sourceStart);
  const end = readPositiveInteger(params.sourceEnd);
  if (start !== null && end !== null && end > start) {
    return { kind: "text", start, end };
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
